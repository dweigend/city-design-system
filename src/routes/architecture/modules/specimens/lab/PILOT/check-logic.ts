import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { PILOT_LOGIC_CONFIG } from './config';
import { pilotLabEntries } from './index';
import type { Box3, Face } from './kit';
import type { TaggedBody, TaggedBuilding, TaggedConnector, TaggedOpening } from './measure';

const { openingEdgeMarginM, minReadableOffsetM, toleranceM } = PILOT_LOGIC_CONFIG;
const marginEpsilon = 1e-4;
const epsilon = 1e-9;
const contactReachM = 0.35;
const minimumBearingAreaM2 = 0.05;
const axes = [0, 1, 2] as const;
const axisIndices = { x: 0, y: 1, z: 2 } as const;
type Axis = (typeof axes)[number];

const lo = (bounds: Box3, axis: Axis) => bounds[axis * 2];
const hi = (bounds: Box3, axis: Axis) => bounds[axis * 2 + 1];
const center = (bounds: Box3, axis: Axis) => (lo(bounds, axis) + hi(bounds, axis)) / 2;
const faceAxis = (face: Face) => axisIndices[face[1] as keyof typeof axisIndices];
const facePlane = (bounds: Box3, face: Face) => (face[0] === '+' ? hi : lo)(bounds, faceAxis(face));
const tangentAxes = (face: Face) => axes.filter((axis) => axis !== faceAxis(face));
const overlap = (a: Box3, b: Box3, axis: Axis) =>
	Math.min(hi(a, axis), hi(b, axis)) - Math.max(lo(a, axis), lo(b, axis));
const within = (value: number, min: number, max: number, reach: number) =>
	value >= min - reach && value <= max + reach;
const close = (a: number, b: number) => Math.abs(a - b) <= toleranceM + epsilon;
const pieces = (body: TaggedBody) => body.boxes ?? [body.bounds];
const xy = ([x0, x1, y0, y1]: Box3) => [x0, x1, y0, y1] as const;

type Point = TaggedConnector['start'];
type Target = TaggedConnector['startTarget'];
type XYBounds = NonNullable<Target['xyBounds']>;

function xyDistance([x, y]: Point, [x0, x1, y0, y1]: XYBounds) {
	return Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1));
}

function measureDatums(building: TaggedBuilding) {
	const levels = building.variant === 'tall-entrance' ? building.levelElevationsM : undefined;
	const misses = building.datums.flatMap(({ id, z }) => {
		const uniform = Math.round(z / building.storeyHeightM) * building.storeyHeightM;
		const offsetM = levels?.length
			? Math.min(...levels.map((level) => Math.abs(z - level)))
			: Math.abs(z - uniform);
		return close(offsetM, 0) ? [] : [{ id, offsetM }];
	});
	const total = building.datums.length;
	return { count: misses.length, total, fraction: total ? misses.length / total : 0, misses };
}

function meetsDoor(point: Point, opening: TaggedOpening) {
	const normal = faceAxis(opening.face);
	const [along, other] = tangentAxes(opening.face);
	return (
		close(point[2], opening.thresholdZ ?? opening.bounds[4]) &&
		Math.abs(point[normal] - facePlane(opening.bounds, opening.face)) <= contactReachM + epsilon &&
		within(point[along], lo(opening.bounds, along), hi(opening.bounds, along), toleranceM) &&
		within(point[other], lo(opening.bounds, other), hi(opening.bounds, other), toleranceM)
	);
}

function doorHasLanding(opening: TaggedOpening, building: TaggedBuilding) {
	const threshold = opening.thresholdZ ?? opening.bounds[4];
	if (!close(threshold, opening.bounds[4])) return false;
	if (close(threshold, 0)) return true;
	const point: Point = [center(opening.bounds, 0), center(opening.bounds, 1), threshold];
	const atFace: [number, number, number] = [...point];
	atFace[faceAxis(opening.face)] = facePlane(opening.bounds, opening.face);
	return (
		building.datums.some(
			(datum) =>
				datum.kind === 'landing' &&
				close(datum.z, threshold) &&
				building.connectors.some(
					({ start, end }) => meetsDoor(start, opening) || meetsDoor(end, opening)
				)
		) ||
		building.bodies.some(
			(body) =>
				body.id !== opening.hostId &&
				pieces(body).some(
					(bounds) => close(bounds[5], threshold) && xyDistance(atFace, xy(bounds)) <= toleranceM
				)
		)
	);
}

function measureMargins(building: TaggedBuilding, hosts: ReadonlyMap<string, TaggedBody>) {
	const openings = building.openings.map((opening) => {
		const host = hosts.get(opening.hostId);
		if (!host) return { id: opening.id, minMarginM: null, violations: ['missing host'] };
		const normal = faceAxis(opening.face);
		const plane = facePlane(opening.bounds, opening.face);
		const tangents = tangentAxes(opening.face);
		const exemptBottom = opening.kind === 'door' && doorHasLanding(opening, building);
		const margins = tangents.flatMap((axis) => {
			const edges = [
				{ edge: `+${'xyz'[axis]}`, marginM: hi(host.bounds, axis) - hi(opening.bounds, axis) }
			];
			if (axis !== 2 || !exemptBottom) {
				edges.push({
					edge: `-${'xyz'[axis]}`,
					marginM: lo(opening.bounds, axis) - lo(host.bounds, axis)
				});
			}
			return edges;
		});
		for (const body of building.bodies) {
			if (body.id === host.id) continue;
			const onFace = pieces(body).filter((bounds) =>
				within(plane, lo(bounds, normal), hi(bounds, normal), epsilon)
			);
			if (!onFace.length) continue;
			const marginM = Math.min(
				...onFace.map((bounds) =>
					Math.hypot(...tangents.map((axis) => Math.max(0, -overlap(bounds, opening.bounds, axis))))
				)
			);
			margins.push({ edge: body.id, marginM });
		}
		return {
			id: opening.id,
			minMarginM: Math.min(...margins.map(({ marginM }) => marginM)),
			violations: margins
				.filter(({ marginM }) => marginM < openingEdgeMarginM - marginEpsilon)
				.map(({ edge }) => edge)
		};
	});
	const margins = openings.flatMap(({ minMarginM }) => (minMarginM === null ? [] : [minMarginM]));
	return {
		count: openings.reduce((sum, opening) => sum + opening.violations.length, 0),
		openingsWithViolations: openings.filter((opening) => opening.violations.length > 0).length,
		minMarginM: margins.length ? Math.min(...margins) : null,
		openings
	};
}

function measureCentering(
	openings: TaggedBuilding['openings'],
	hosts: ReadonlyMap<string, TaggedBody>
) {
	const misses = openings.flatMap((opening) => {
		const host = hosts.get(opening.hostId);
		const tangents = tangentAxes(opening.face);
		const axis = opening.axisKind ? axisIndices[opening.axisKind] : tangents[0];
		let offsetM: number | null = null;
		if (opening.bayAxisCoord !== undefined) {
			offsetM = Math.abs(center(opening.bounds, axis) - opening.bayAxisCoord);
		} else if (host) {
			const directions = opening.axisKind ? [axis] : tangents;
			offsetM = Math.hypot(
				...directions.map(
					(direction) => center(opening.bounds, direction) - center(host.bounds, direction)
				)
			);
		}
		return offsetM === null || !close(offsetM, 0) ? [{ id: opening.id, offsetM }] : [];
	});
	return { count: misses.length, misses };
}

const spread = (values: readonly number[]) =>
	values.length ? Math.max(...values) - Math.min(...values) : 0;

function measureRepetition(openings: TaggedBuilding['openings']) {
	const groups = new Map<string, TaggedOpening[]>();
	for (const opening of openings) {
		if (!opening.repetitionGroup) continue;
		const group = groups.get(opening.repetitionGroup) ?? [];
		group.push(opening);
		groups.set(opening.repetitionGroup, group);
	}
	const results = [...groups].map(([id, group]) => {
		const coordinates = axes.map((axis) =>
			group.map((opening) => center(opening.bounds, axis)).sort((a, b) => a - b)
		);
		const spans = coordinates.map(spread);
		const direction = tangentAxes(group[0].face).reduce((a, b) => (spans[a] >= spans[b] ? a : b));
		const sorted = coordinates[direction];
		const spacingSpreadM = spread(sorted.slice(1).map((value, index) => value - sorted[index]));
		const alignmentSpreadM = Math.max(...spans.filter((_, axis) => axis !== direction));
		return { id, spacingSpreadM, alignmentSpreadM };
	});
	const count = results.reduce(
		(sum, { spacingSpreadM, alignmentSpreadM }) =>
			sum + Number(!close(spacingSpreadM, 0)) + Number(!close(alignmentSpreadM, 0)),
		0
	);
	return { count, groups: results };
}

function measureNearMisses(building: TaggedBuilding) {
	const misses: { a: string; b: string; axis: string; planes: string; distanceM: number }[] = [];
	function compare(
		a: TaggedBody | TaggedOpening,
		b: TaggedBody | TaggedOpening,
		directions: readonly Axis[]
	) {
		for (const axis of directions) {
			for (const first of [lo, hi]) {
				for (const second of [lo, hi]) {
					const distanceM = Math.abs(first(a.bounds, axis) - second(b.bounds, axis));
					if (distanceM >= toleranceM - epsilon && distanceM < minReadableOffsetM - epsilon) {
						const planes = `${first === lo ? '-' : '+'}${second === lo ? '-' : '+'}`;
						misses.push({ a: a.id, b: b.id, axis: 'xyz'[axis], planes, distanceM });
					}
				}
			}
		}
	}
	for (const [index, a] of building.bodies.entries()) {
		for (const b of building.bodies.slice(index + 1)) {
			if (axes.every((axis) => overlap(a.bounds, b.bounds, axis) >= -minReadableOffsetM))
				compare(a, b, axes);
		}
	}
	for (const [index, a] of building.openings.entries()) {
		for (const b of building.openings.slice(index + 1)) {
			if (
				a.face === b.face &&
				Math.abs(facePlane(a.bounds, a.face) - facePlane(b.bounds, b.face)) < epsilon
			) {
				compare(a, b, tangentAxes(a.face));
			}
		}
	}
	return { count: misses.length, misses };
}

/** Measures the union of bearing patches so split or overlapping CSG boxes count once. */
function bearingArea(patches: readonly XYBounds[]) {
	const cuts = [...new Set(patches.flatMap(([x0, x1]) => [x0, x1]))].sort((a, b) => a - b);
	let area = 0;
	for (let i = 1; i < cuts.length; i++) {
		const [left, right] = [cuts[i - 1], cuts[i]];
		const spans = patches
			.filter(([x0, x1]) => x0 <= left && x1 >= right)
			.sort((a, b) => a[2] - b[2]);
		let coveredTo = -Infinity;
		for (const [, , y0, y1] of spans) {
			area += (right - left) * Math.max(0, y1 - Math.max(y0, coveredTo));
			coveredTo = Math.max(coveredTo, y1);
		}
	}
	return area;
}

function transfersLoad(body: TaggedBody, support: TaggedBody) {
	const declaredHost = body.parentId === support.id;
	if (
		declaredHost &&
		body.relation === 'inserted-in' &&
		axes.every((axis) => overlap(body.bounds, support.bounds, axis) > epsilon)
	)
		return true;
	const patches: XYBounds[] = [];
	for (const a of pieces(body)) {
		for (const b of pieces(support)) {
			const shared = axes.map((axis) => overlap(a, b, axis));
			if (
				declaredHost &&
				body.cantilever === true &&
				shared.every((distance) => distance >= -toleranceM) &&
				shared.filter((distance) => distance > epsilon).length >= 2
			)
				return true;
			if (close(a[4], b[5]) && shared[0] > 0 && shared[1] > 0) {
				patches.push([
					Math.max(a[0], b[0]),
					Math.min(a[1], b[1]),
					Math.max(a[2], b[2]),
					Math.min(a[3], b[3])
				]);
			}
		}
	}
	return bearingArea(patches) >= minimumBearingAreaM2 - epsilon;
}

function measureLoadPaths(building: TaggedBuilding) {
	const supported = new Set(
		building.bodies.filter(({ bounds }) => bounds[4] <= toleranceM).map(({ id }) => id)
	);
	let previousSize = -1;
	while (previousSize !== supported.size) {
		previousSize = supported.size;
		for (const body of building.bodies) {
			if (supported.has(body.id)) continue;
			if (
				building.bodies.some((support) => supported.has(support.id) && transfersLoad(body, support))
			) {
				supported.add(body.id);
			}
		}
	}
	const unsupportedBodies = building.bodies
		.filter(({ id }) => !supported.has(id))
		.map(({ id }) => id);
	const unsupportedVariant = building.unsupportedReason ? 1 : 0;
	return {
		count: unsupportedBodies.length + unsupportedVariant,
		unsupportedBodies,
		unsupportedVariant
	};
}

function meetsTarget(
	point: Point,
	target: Target,
	building: TaggedBuilding,
	hosts: ReadonlyMap<string, TaggedBody>
) {
	if (!close(point[2], target.z)) return false;
	if (target.xyBounds && xyDistance(point, target.xyBounds) > contactReachM + epsilon) return false;
	if (target.kind === 'door') {
		return building.openings.some(
			(opening) =>
				opening.kind === 'door' &&
				(target.id === undefined || target.id === opening.hostId) &&
				hosts.has(opening.hostId) &&
				meetsDoor(point, opening)
		);
	}
	if (target.xyBounds || target.kind === 'ground') return true;
	const body = target.id ? hosts.get(target.id) : undefined;
	return (
		body !== undefined &&
		pieces(body).some(
			(bounds) =>
				xyDistance(point, xy(bounds)) <= contactReachM + epsilon && close(point[2], bounds[5])
		)
	);
}

function measureConnectors(building: TaggedBuilding, hosts: ReadonlyMap<string, TaggedBody>) {
	const misses = building.connectors.flatMap((connector) =>
		(['start', 'end'] as const).flatMap((side) =>
			meetsTarget(connector[side], connector[`${side}Target`], building, hosts)
				? []
				: [{ id: connector.id, side }]
		)
	);
	return { count: misses.length, misses };
}

function countFreeNumbers(path: string) {
	const source = ts.createSourceFile(
		path,
		readFileSync(path, 'utf8'),
		ts.ScriptTarget.Latest,
		true
	);
	let count = 0;
	function visit(node: ts.Node) {
		if (
			ts.isVariableDeclaration(node) &&
			ts.isIdentifier(node.name) &&
			/config$/i.test(node.name.text)
		)
			return;
		if (ts.isForStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node)) {
			visit(node.statement);
			return;
		}
		if (ts.isNumericLiteral(node)) {
			const unary =
				ts.isPrefixUnaryExpression(node.parent) &&
				node.parent.operator === ts.SyntaxKind.MinusToken;
			const value = Number(node.text) * (unary ? -1 : 1);
			if (![0, 1, -1, 2].includes(value)) count++;
		}
		ts.forEachChild(node, visit);
	}
	visit(source);
	return count;
}

function measureNumbers(building: TaggedBuilding) {
	const dimensions = [...building.bodies, ...building.openings].flatMap(({ bounds }) =>
		axes
			.map((axis) => Math.round((hi(bounds, axis) - lo(bounds, axis)) / marginEpsilon))
			.filter((size) => size > 0)
	);
	return {
		freeNumbers: building.sourceFile ? countFreeNumbers(building.sourceFile) : null,
		distinctDimensions: new Set(dimensions).size
	};
}

export function evaluatePilotLogic(building: TaggedBuilding) {
	const hosts = new Map(building.bodies.map((body) => [body.id, body]));
	const l1 = measureDatums(building);
	const l2 = measureMargins(building, hosts);
	const l3 = measureCentering(building.openings, hosts);
	const l4 = measureRepetition(building.openings);
	const l5 = measureNearMisses(building);
	const l6 = measureLoadPaths(building);
	const l7 = measureConnectors(building, hosts);
	const l8 = measureNumbers(building);
	const hardMisfits = l2.count + l6.count + l7.count;
	const softMisfits = l1.count + l3.count + l4.count + l5.count;
	return {
		hardMisfits,
		softMisfits,
		l1,
		l2,
		l3,
		l4,
		l5,
		l6,
		l7,
		l8,
		passNoHardMisfit: hardMisfits === 0
	};
}

function runCli(args: string[]) {
	if (args.length && (args.length !== 2 || args[0] !== '--out' || !args[1])) {
		throw new Error('Usage: bun run check-logic.ts [--out <path>]');
	}
	const results = [...pilotLabEntries].flatMap(([id, { build, variant }]) => {
		if (id.endsWith('-base')) return [];
		const { geometry } = build(variant);
		return [{ geometry, ...evaluatePilotLogic(geometry) }];
	});
	const output = JSON.stringify(results, null, 2) + '\n';
	if (args[1]) writeFileSync(args[1], output);
	else process.stdout.write(output);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	runCli(process.argv.slice(2));
}
