import { externalStair } from '../../../config/architecture-growth';
import type { Op } from '../../core/dataflow';
import { readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import type { PlaceableObject } from '../../core/object';
import {
	readPortIndex,
	readPortKey,
	type ModulePort,
	type PortRef
} from '../../domain/module-body';
import {
	createExternalStairObject,
	readStairFlight,
	type StairRailSide
} from '../../domain/movement-network';
import {
	createMemberGraph,
	type JointLoad,
	type StructuralJoint,
	type StructuralMember
} from '../../domain/structure';
import type { BearingLayout, StructuralLoadCase, StructureSite } from '../architecture-structure';
import { readStairObstruction } from './stair-clearance';

/** A level port: a side port of a module and the level of its face the stair lands on. */
export type StairStop = PortRef & Readonly<{ at?: 'floor' | 'top' }>;

/** Figures of an external stair in display order. */
export const externalStairFigures = Object.freeze(['straight', 'zigzag'] as const);

/** One straight flight between two level ports, or a zigzag through every stop in order. */
export type ExternalStairFigure = (typeof externalStairFigures)[number];

/** Graph parameters of an external stair (V2): its stops, figure, width, plinth and rail. */
export type ExternalStairParameters = Readonly<{
	id: string;
	figure: ExternalStairFigure;
	stops: readonly StairStop[];
	widthM?: number;
	plinth?: boolean;
	rail?: boolean;
}>;

/** The occupied site, its bearing layout and the load case the stair joins. */
export type ExternalStairInput = StructuralLoadCase &
	Readonly<{ site: StructureSite; layout: BearingLayout }>;

/** The drawn run, its centerline and the load case with the stair's members and loads. */
export type ExternalStairResult = StructuralLoadCase &
	Readonly<{ stair: PlaceableObject; route: readonly Vec3[] }>;

type StairError = 'invalid-stop' | 'unreachable-stop' | 'too-steep';
type Failure = Readonly<{ ok: false; code: StairError; message: string }>;

type Stop = Readonly<{
	port: ModulePort;
	point: Vec2;
	normal: Vec2;
	z: number;
}>;

const tolerance = externalStair.stairToleranceM;
const half = (value: number) => value / /* Exact arithmetic: a centerline halves a width. */ 2;
const minus = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const plus = (a: Vec2, b: Vec2, k = /* Exact arithmetic: unit step. */ 1): Vec2 => [
	a[0] + b[0] * k,
	a[1] + b[1] * k
];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const leftOf = ([x, y]: Vec2): Vec2 => [-y, x];
const unit = (vector: Vec2): Vec2 => {
	const size = Math.hypot(vector[0], vector[1]);
	if (size > tolerance) return [vector[0] / size, vector[1] / size];
	return /* Exact arithmetic: a zero vector has no direction. */ [0, 0];
};
const fail = (code: StairError, message: string): Failure => ({ ok: false, code, message });

function readStops(
	{ site }: Pick<ExternalStairInput, 'site'>,
	{ figure, stops }: ExternalStairParameters,
	widthM: number
): Stop[] | Failure {
	const stopCount = Array.isArray(stops) ? stops.length : 0;
	if (stopCount < /* Exact arithmetic: a flight needs both ends. */ 2)
		return fail('invalid-stop', 'An external stair needs two level ports');
	const ports = readPortIndex(site.bodies);
	const offset = externalStair.stairFacadeGapM + half(widthM);
	const read = (stop: StairStop): Stop | Failure => {
		const port = ports.get(readPortKey(stop));
		const body = site.bodies.find(({ id }) => id === stop.module);
		const patch = body?.patches.find(({ id }) => id === stop.socket);
		if (!port || !patch || port.role.facing !== 'side')
			return fail('invalid-stop', `No exposed side port ${stop.module}/${stop.socket}`);
		const across = port.role.across === null ? undefined : site.occupancy.get(port.role.across);
		if (
			across !== undefined &&
			!site.bodies.some(({ id, placement }) => id === across && placement)
		)
			return fail(
				'unreachable-stop',
				`The face at ${stop.module}/${stop.socket} is blocked by an occupied cell`
			);
		const loop = body?.placement ? patch.inset : patch.loop;
		const heights = loop.map((point) => point[2]);
		const normal = unit([port.frame.normal[0], port.frame.normal[1]]);
		const [x, y] = port.frame.origin;
		const [faceX, faceY] = readVertexMean(loop);
		// Legacy stops use the nominal envelope. Explicit stops use the resolved surface.
		const faceOffset = dot(minus([faceX, faceY], [x, y]), normal);
		return {
			port,
			normal,
			point: plus([x, y], normal, faceOffset + offset),
			z: stop.at === 'top' ? Math.max(...heights) : Math.min(...heights)
		};
	};
	const resolved: Stop[] = [];
	for (const stop of stops) {
		const next = read(stop);
		if ('ok' in next) return next;
		const previous = resolved.at(-1);
		if (previous && Math.hypot(...minus(next.point, previous.point)) <= tolerance)
			return fail('invalid-stop', 'Consecutive stair stops need horizontal run length');
		resolved.push(next);
	}
	if (figure !== 'straight') return resolved;
	const [first] = resolved;
	if (!resolved.every((stop) => sharesFacade(first, stop)))
		return fail(
			'unreachable-stop',
			'Straight stair stops must share one facade plane and outward direction'
		);
	return [first, resolved[resolved.length - 1]];
}

function sharesFacade(a: Stop, b: Stop) {
	return (
		Math.hypot(...minus(a.normal, b.normal)) <= tolerance &&
		Math.abs(dot(minus(b.point, a.point), a.normal)) <= tolerance
	);
}

/** The plan path between two stops: straight along one facade or around one corner. */
function readPairPath(a: Stop, b: Stop): Vec2[] | Failure {
	const alignment = dot(a.normal, b.normal);
	if (alignment > 1 - tolerance) {
		if (sharesFacade(a, b)) return [a.point, b.point];
		return fail('unreachable-stop', 'Two stops on parallel faces must share the facade plane');
	}
	if (Math.abs(alignment) > tolerance)
		return fail('unreachable-stop', 'Consecutive stops must share a facade or one corner');
	const ta = leftOf(a.normal);
	const tb = leftOf(b.normal);
	const gap = minus(b.point, a.point);
	const det = tb[0] * ta[1] - ta[0] * tb[1];
	const s = (tb[0] * gap[1] - tb[1] * gap[0]) / det;
	const corner = plus(a.point, ta, s);
	const ea = dot(minus(corner, a.point), b.normal);
	const eb = dot(minus(corner, b.point), a.normal);
	if ((ea > tolerance && eb > tolerance) || (ea < -tolerance && eb < -tolerance))
		return [a.point, corner, b.point];
	return fail('unreachable-stop', 'The corner between two stops lies behind a facade');
}

function readStations(path: readonly Vec2[]) {
	const stations = /* Exact arithmetic: the path starts at station zero. */ [0];
	for (let i = 1; i < path.length; i++)
		stations.push(stations[i - 1] + Math.hypot(...minus(path[i], path[i - 1])));
	return stations;
}

function pointAt(path: readonly Vec2[], stations: readonly number[], s: number): Vec2 {
	for (let i = 1; i < path.length; i++) {
		if (s > stations[i] + tolerance && i < path.length - 1) continue;
		const span = stations[i] - stations[i - 1];
		const t = span > tolerance ? (s - stations[i - 1]) / span : 0;
		return plus(path[i - 1], minus(path[i], path[i - 1]), t);
	}
	return path[0];
}

/** Elevation knots along the pair: the flight adjoins the higher landing, and the spare length
 * up to the nearest corner or lower landing stays level at the lower stop's height. */
const origin = /* Exact arithmetic: knots count from the first stop. */ 0;

function readKnots(a: Stop, b: Stop, stations: readonly number[]): [number, number][] | Failure {
	const total = stations[stations.length - 1];
	const rise = b.z - a.z;
	if (Math.abs(rise) <= tolerance)
		return [
			[origin, a.z],
			[total, b.z]
		];
	const landing = half(externalStair.stairLandingLengthM);
	const corners = stations.slice(1, -1);
	const highB = rise > 0;
	const edge = highB ? total - landing : landing;
	const bound = highB
		? Math.max(landing, ...corners.filter((s) => s < edge - tolerance))
		: Math.min(total - landing, ...corners.filter((s) => s > edge + tolerance));
	const flight = readStairFlight(Math.abs(rise), Math.abs(edge - bound));
	if (!flight || (highB ? bound > edge : bound < edge))
		return fail('too-steep', `No walkable flight fits between ${a.port.owner} and ${b.port.owner}`);
	const foot = highB ? edge - flight.goingM : edge + flight.goingM;
	return highB
		? [
				[origin, a.z],
				[foot, a.z],
				[edge, b.z],
				[total, b.z]
			]
		: [
				[origin, a.z],
				[edge, a.z],
				[foot, b.z],
				[total, b.z]
			];
}

function heightAt(knots: readonly (readonly [number, number])[], s: number) {
	for (let i = 1; i < knots.length; i++) {
		const [s0, z0] = knots[i - 1];
		const [s1, z1] = knots[i];
		if (s > s1 + tolerance) continue;
		return s1 - s0 > tolerance ? z0 + ((z1 - z0) * (s - s0)) / (s1 - s0) : z1;
	}
	return knots[knots.length - 1][1];
}

function readPairRoute(a: Stop, b: Stop): Vec3[] | Failure {
	const path = readPairPath(a, b);
	if ('ok' in path) return path;
	const stations = readStations(path);
	if (stations[stations.length - 1] <= tolerance)
		return fail('invalid-stop', 'Consecutive stair stops need horizontal run length');
	const knots = readKnots(a, b, stations);
	if ('ok' in knots) return knots;
	const marks = [...new Set([...stations, ...knots.map(([s]) => s)])].sort((x, y) => x - y);
	return marks
		.filter((s, i) => i === 0 || s - marks[i - 1] > tolerance)
		.map((s): Vec3 => [...pointAt(path, stations, s), heightAt(knots, s)]);
}

/** The centerline from the first to the last stop, with a half landing beyond each end, and the
 * index of every stop on it. */
function readRoute(stops: readonly Stop[]): { route: Vec3[]; marks: number[] } | Failure {
	const landing = half(externalStair.stairLandingLengthM);
	const route: Vec3[] = [];
	const marks: number[] = [];
	for (let i = 1; i < stops.length; i++) {
		const pair = readPairRoute(stops[i - 1], stops[i]);
		if ('ok' in pair) return pair;
		if (i === 1) marks.push(/* Exact arithmetic: the first stop opens the route. */ 0);
		route.push(...(i === 1 ? pair : pair.slice(1)));
		marks.push(route.length - 1);
	}
	const extend = (end: Vec3, next: Vec3): Vec3 => {
		const direction = unit(minus([end[0], end[1]], [next[0], next[1]]));
		return [...plus([end[0], end[1]], direction, landing), end[2]];
	};
	const first = extend(route[0], route[1]);
	const last = extend(route[route.length - 1], route[route.length - 2]);
	return { route: [first, ...route, last], marks: marks.map((index) => index + 1) };
}

function readRailSide(route: readonly Vec3[], first: Stop): StairRailSide {
	const direction = minus([route[1][0], route[1][1]], [route[0][0], route[0][1]]);
	return dot(leftOf(direction), first.normal) > 0 ? 'left' : 'right';
}

function nearest(position: Vec3, joints: readonly StructuralJoint[]) {
	let best: StructuralJoint | undefined;
	let distance = Infinity;
	for (const joint of joints) {
		const d = Math.hypot(...position.map((value, i) => value - joint.position[i]));
		if (d < distance) [best, distance] = [joint, d];
	}
	return best;
}

/** Adds the stair to the load case: a beam along its centerline, posts through a plinth or
 * brackets from each landing into the host cell's bearing joints, and its plan load. */
function readStairStructure(
	input: ExternalStairInput,
	id: string,
	route: readonly Vec3[],
	stops: readonly (Stop & { index: number })[],
	{ plinth, widthM }: { plinth: boolean; widthM: number }
): StructuralLoadCase | Failure {
	const groundZ = input.site.site.lattice.datumZ;
	const grounded = (point: Vec3) => point[2] <= groundZ + tolerance;
	const joints: StructuralJoint[] = route.map((position, i) => ({
		id: `${id}/joint/${i}`,
		position,
		support: grounded(position) ? 'pinned' : 'free'
	}));
	const members: StructuralMember[] = route.slice(1).map((_, i) => ({
		id: `${id}/run/${i}`,
		from: joints[i].id,
		to: joints[i + 1].id,
		role: 'beam',
		section: 'light'
	}));
	const supports: StructuralJoint[] = [];
	if (plinth)
		for (const [i, position] of route.entries()) {
			if (grounded(position)) continue;
			const foot: StructuralJoint = {
				id: `${id}/foot/${i}`,
				position: [position[0], position[1], groundZ],
				support: 'pinned'
			};
			supports.push(foot);
			members.push({
				id: `${id}/post/${i}`,
				from: joints[i].id,
				to: foot.id,
				role: 'column',
				section: 'light'
			});
		}
	else
		for (const { index, port } of stops) {
			if (grounded(route[index])) continue;
			const host = input.layout.cellJoints.get(port.role.cell ?? '') ?? [];
			const candidates = input.graph.joints.filter(({ id: joint }) => host.includes(joint));
			const anchor = nearest(route[index], candidates);
			if (!anchor)
				return fail(
					'unreachable-stop',
					`No bearing joint on host cell ${port.role.cell} for the stair bracket`
				);
			members.push({
				id: `${id}/bracket/${index}`,
				from: joints[index].id,
				to: anchor.id,
				role: 'beam',
				section: 'light'
			});
		}
	const added = new Map<string, number>();
	for (let i = 1; i < route.length; i++) {
		const [a, b] = [route[i - 1], route[i]];
		const share = half(
			Math.hypot(b[0] - a[0], b[1] - a[1]) * widthM * externalStair.stairLoadKNPerM2
		);
		for (const joint of [joints[i - 1].id, joints[i].id])
			added.set(joint, (added.get(joint) ?? 0) + share);
	}
	const loads: JointLoad[] = [
		...input.loads,
		...[...added].map(([joint, forceKN]) => ({ joint, forceKN }))
	];
	const graph = createMemberGraph({
		joints: [...input.graph.joints, ...joints, ...supports],
		members: [...input.graph.members, ...members],
		...(input.graph.definitions && { definitions: input.graph.definitions })
	});
	return { graph, loads, ...(input.transfers && { transfers: input.transfers }) };
}

/** Resolves an external stair from its level ports and adds it to the load case. */
export function buildExternalStair(
	input: ExternalStairInput,
	parameters: ExternalStairParameters
): Readonly<{ ok: true; value: ExternalStairResult }> | Failure {
	const widthM = parameters.widthM ?? externalStair.externalStairWidthM;
	if (!(widthM > 0) || !Number.isFinite(widthM))
		return fail('invalid-stop', 'An external stair needs a positive width');
	const stops = readStops(input, parameters, widthM);
	if ('ok' in stops) return stops;
	const resolved = readRoute(stops);
	if ('ok' in resolved) return resolved;
	const { route, marks } = resolved;
	const plinth = parameters.plinth === true;
	const run = {
		id: parameters.id,
		points: route,
		widthM,
		groundZ: input.site.site.lattice.datumZ,
		plinth,
		...(parameters.rail && { rail: readRailSide(route, stops[0]) })
	};
	const obstruction = readStairObstruction(input.site, run);
	if (obstruction !== undefined)
		return fail(
			'unreachable-stop',
			`The stair run or landing intersects occupied cell ${obstruction}`
		);
	const indexed = stops.map((stop, i) => ({ ...stop, index: marks[i] }));
	const structure = readStairStructure(input, parameters.id, route, indexed, { plinth, widthM });
	if ('ok' in structure) return structure;
	const stair = createExternalStairObject(run);
	return { ok: true, value: { stair, route, ...structure } };
}

/** Lays an external stair (V2) along the facade between level ports and joins its load case. */
export const externalStairOp = Object.freeze({
	id: 'external-stair' as const,
	ports: Object.freeze({
		inputs: Object.freeze(['site', 'layout', 'graph', 'loads', 'transfers']),
		outputs: Object.freeze(['stair', 'route', 'graph', 'loads', 'transfers'])
	}),
	version: '2',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'structure-site' },
			{ name: 'layout', kind: 'bearing-layout' },
			{ name: 'graph', kind: 'member-graph' },
			{ name: 'loads', kind: 'loads' },
			{ name: 'transfers', kind: 'transfers', optional: true }
		],
		outputs: [
			{ name: 'stair', kind: 'object' },
			{ name: 'route', kind: 'polyline' },
			{ name: 'graph', kind: 'member-graph' },
			{ name: 'loads', kind: 'loads' },
			{ name: 'transfers', kind: 'transfers', optional: true }
		]
	},
	run: buildExternalStair
} satisfies Op<ExternalStairInput, ExternalStairResult, ExternalStairParameters, StairError>);
