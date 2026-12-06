import {
	isPointInsideSimpleRing,
	measurePointSegmentDistance,
	displacement,
	dotProduct,
	sum,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { createObjectPort, objectPortVersion, type Part } from '../../core/object';
import { foundationDepthM } from '../../../config/architecture-growth';
import {
	readPortKey,
	readPortRef,
	type ModulePort,
	type PortRef,
	type SinkSolid
} from '../../domain/module-body';
import { hasSpanPortFit, readSpanLoft, spanStock } from '../../domain/module-connection';
import { boundSolid, solidsOverlap } from './solid-clearance';
import type { StructureSite } from '../architecture-structure';

const up: Vec3 = /* Exact arithmetic: world vertical basis. */ [0, 0, 1];
const down: Vec3 = /* Exact arithmetic: underside normal. */ [0, 0, -1];
const east: Vec3 = /* Exact arithmetic: world X basis. */ [1, 0, 0];
const north: Vec3 = /* Exact arithmetic: world Y basis. */ [0, 1, 0];
const south: Vec3 = /* Exact arithmetic: reverse Y basis. */ [0, -1, 0];
const halfWidth = spanStock.supportWidthM / /* Exact arithmetic: half width. */ 2;
const level = /* Exact arithmetic: one plane has zero vertical offset. */ 0;
const tolerance = spanStock.toleranceM;
const aperture: readonly Vec2[] = [
	[-halfWidth, -halfWidth],
	[halfWidth, -halfWidth],
	[halfWidth, halfWidth],
	[-halfWidth, halfWidth]
];

function contactLoop(origin: Vec3) {
	return aperture.map(([x, y]) => sum(origin, [x, y, level]));
}

function port(
	owner: string,
	socket: string,
	cell: string,
	origin: Vec3,
	seat: boolean
): ModulePort {
	return createObjectPort({
		version: objectPortVersion,
		owner,
		socket,
		role: { cell, across: null, facing: seat ? 'floor' : 'roof' },
		frame: { origin, normal: seat ? down : up, u: east, v: seat ? south : north },
		aperture
	});
}

function onGround(point: Vec3, loops: readonly (readonly Vec2[])[]) {
	const xy: Vec2 = [point[0], point[1]];
	return loops.some(
		(loop) =>
			isPointInsideSimpleRing(xy, loop) ||
			loop.some(
				(a, i) => measurePointSegmentDistance(xy, a, loop[(i + 1) % loop.length]) <= tolerance
			)
	);
}

function groundBearing(id: string, top: Vec3, { site }: StructureSite) {
	const datum = site.lattice.datumZ;
	const nodes = new Set(
		site.lattice.nodes.flatMap(({ id, position, groundContact }) =>
			groundContact && Math.abs(position[2] - datum) <= tolerance ? [id] : []
		)
	);
	const floor = site.space.cells.flatMap(({ id, groundJoints, faces }) =>
		faces.flatMap(({ normal, loop }) =>
			normal[2] < 0 &&
			groundJoints.length > 0 &&
			groundJoints.every((joint) => nodes.has(joint)) &&
			loop.every((point) => Math.abs(point[2] - datum) <= tolerance)
				? [{ id, outline: loop.map(([x, y]): Vec2 => [x, y]) }]
				: []
		)
	);
	const contact: Vec3 = [top[0], top[1], datum];
	const patch = contactLoop(contact);
	const cell = floor.find(({ outline }) => onGround(contact, [outline]));
	if (
		!cell ||
		!patch.every((point) =>
			onGround(
				point,
				floor.map(({ outline }) => outline)
			)
		)
	)
		return;
	return { port: port(id, 'ground', cell.id, contact, false), contact, ground: true };
}

export type ResolvedSpanSupport = Readonly<{
	id: string;
	material: SinkSolid;
	seat: ModulePort;
	bearing: ModulePort;
	contacts: readonly [Vec3, Vec3];
	patchM: readonly Vec3[];
	ground: boolean;
	wall?: true;
}>;

export function resolveSpanSupport(
	id: string,
	seat: ModulePort,
	site: StructureSite,
	materials: readonly SinkSolid[],
	requested?: PortRef
): ResolvedSpanSupport | string {
	const top = seat.frame.origin;
	if (
		seat.role.facing !== 'floor' ||
		dotProduct(seat.frame.normal, down) < 1 - tolerance ||
		!hasSpanPortFit(seat, contactLoop(top))
	)
		return 'Support seat misses a horizontal underside';
	const roof = site.bodies.flatMap(({ ports }) =>
		ports.flatMap((bearing) => {
			const { role, frame } = bearing;
			if (
				bearing.owner === seat.owner ||
				role.facing !== 'roof' ||
				dotProduct(frame.normal, up) < 1 - tolerance
			)
				return [];
			const contact: Vec3 = [top[0], top[1], frame.origin[2]];
			return top[2] - contact[2] > tolerance && hasSpanPortFit(bearing, contactLoop(contact))
				? [{ port: bearing, contact, ground: false }]
				: [];
		})
	);
	const ground = groundBearing(id, top, site);
	const candidates = [
		...roof,
		...(ground && top[2] - ground.contact[2] > tolerance ? [ground] : [])
	].sort((a, b) => b.contact[2] - a.contact[2]);
	const bearing = requested
		? candidates.find(
				(candidate) => readPortKey(readPortRef(candidate.port)) === readPortKey(requested)
			)
		: candidates[0];
	if (!bearing) return 'Support has no bearing below its seat';
	const patchM = contactLoop(top).toReversed();
	const facesM = readSpanLoft(patchM, contactLoop(bearing.contact).toReversed());
	const solid = boundSolid(facesM);
	const block = materials.find((piece) => solidsOverlap(solid, boundSolid(piece.facesM)));
	if (block) return `Support clearance blocked by ${block.body}`;
	return {
		id,
		seat,
		bearing: bearing.port,
		contacts: [top, bearing.contact],
		patchM,
		ground: bearing.ground,
		material: { body: id, facesM }
	};
}

export function createSpanSeat(owner: string, socket: string, cell: string, point: Vec3) {
	return port(owner, socket, cell, point, true);
}

export function readSupportLink({ id, seat, bearing, contacts }: ResolvedSpanSupport) {
	return {
		id,
		role: 'support' as const,
		ends: [readPortRef(seat), readPortRef(bearing)] as const,
		contactsM: contacts
	};
}

export function readSpanFooting({ id, contacts: [, foot] }: ResolvedSpanSupport): Part {
	return {
		id: `${id}/footing`,
		slot: 'foundation',
		shape: {
			kind: 'prism',
			polygon: contactLoop(foot).map(([x, y]) => [x, y]),
			base: foot[2] - foundationDepthM,
			top: foot[2]
		}
	};
}

export function readCantileverRatio(
	axis: Vec3,
	points: readonly Vec3[],
	supports: readonly ResolvedSpanSupport[]
) {
	const along = (point: Vec3) => dotProduct(displacement(points[0], point), axis);
	const extents = points.map(along);
	const bearings = supports.flatMap(({ patchM }) => patchM.map(along));
	const first = Math.min(...bearings);
	const last = Math.max(...bearings);
	return Math.max(first - Math.min(...extents), Math.max(...extents) - last) / (last - first);
}
