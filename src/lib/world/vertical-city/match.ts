import { defaults } from '../../../config/vertical-city';
import { distance, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { createPolygonIndex } from '../../core/polygon-index';
import { clip, intersect } from './polygon';
import { facingPair, proposal } from './span';
import type { BuildingPort, PortOpening, VerticalRole, VerticalSolid, VerticalSpan } from './types';

/** Explicit physical snapshot supplied to a full rematch. The terrain callback must return
 * a conservative terrain and water upper bound over the supplied convex footprint in meters. */
export type VerticalMatchInput = Readonly<{
	owners: ReadonlySet<string>;
	/** Accept only the first clear span per building pair, preferring the lower deck on ties. */
	oneSpanPerPair?: boolean;
	/** Optional minimum normal dot product at both pedestrian landings. */
	minimumPeopleNormalDot?: number;
	ports: readonly BuildingPort[];
	obstacles: readonly VerticalSolid[];
	terrainUpperM: (footprint: readonly Vec2[]) => number;
}>;

function xy([x, y]: Vec3): Vec2 {
	return [x, y];
}

const order = (a: string, b: string) => (a < b ? -1 : Number(a > b));
const priority: readonly VerticalRole[] = ['people', 'water', 'energy'];

function section(solid: VerticalSolid, [x, y]: Vec2) {
	const { slope } = solid;
	if (!slope) return solid;
	const lift =
		(x - slope.origin[0]) * slope.gradient[0] + (y - slope.origin[1]) * slope.gradient[1];
	return { bottom: slope.bottom + lift, top: slope.top + lift };
}

export function obstructs(a: VerticalSolid, b: VerticalSolid) {
	const { toleranceM } = defaults;
	if (a.bottom + toleranceM >= b.top || b.bottom + toleranceM >= a.top) return false;
	const overlap = intersect(a.outline, b.outline);
	const below = clip(
		overlap,
		(point) => section(b, point).top - section(a, point).bottom - toleranceM
	);
	const common = clip(
		below,
		(point) => section(a, point).top - section(b, point).bottom - toleranceM
	);
	return measurePolygon(common).area > toleranceM ** 2;
}

function proposals(
	ports: readonly BuildingPort[],
	preferLowerDeck: boolean,
	minimumPeopleNormalDot?: number
) {
	const { maxSpanM, neighborLimit } = defaults;
	const index = createPolygonIndex(
		ports.map((port) => {
			const [x, y] = xy(port.object.frame.origin);
			return {
				id: port.id,
				outline: [
					[x, y],
					[x, y],
					[x, y]
				] as const,
				port
			};
		})
	);
	const pairs = new Map<string, NonNullable<ReturnType<typeof proposal>>>();
	const evaluated = new Map<string, ReturnType<typeof proposal>>();
	for (const port of ports) {
		const origin = port.object.frame.origin;
		const [x, y] = xy(origin);
		const nearby = index
			.readCandidates([
				[x - maxSpanM, y - maxSpanM],
				[x + maxSpanM, y + maxSpanM]
			])
			.flatMap(({ port: other }) => {
				const [a, b] = port.id < other.id ? [port, other] : [other, port];
				const pair = facingPair(
					a,
					b,
					a.object.role === 'people' ? minimumPeopleNormalDot : undefined
				);
				return pair ? [{ other, pair }] : [];
			})
			.sort((a, b) => a.pair.rank - b.pair.rank || order(a.other.id, b.other.id))
			.slice(0, neighborLimit);
		for (const { pair } of nearby) {
			const pairId = encodeKey([pair.a.id, pair.b.id]);
			if (!evaluated.has(pairId)) evaluated.set(pairId, proposal(pair));
			const value = evaluated.get(pairId);
			if (value) pairs.set(value.span.id, value);
		}
	}
	return [...pairs.values()].sort(
		(a, b) =>
			priority.indexOf(a.span.role) - priority.indexOf(b.span.role) ||
			a.rank - b.rank ||
			(preferLowerDeck ? a.span.sweep.bottom - b.span.sweep.bottom : 0) ||
			order(a.span.id, b.span.id)
	);
}

function clearsTerrain(span: VerticalSpan, upperM: VerticalMatchInput['terrainUpperM']) {
	const {
		sweep,
		centerline: [a, b]
	} = span;
	const [frontLeft, backLeft, backRight, frontRight] = sweep.outline;
	const point = (p: Vec2, q: Vec2, t: number) =>
		[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] as Vec2;
	const count = Math.ceil(distance(a, b) / defaults.terrainProbeM);
	for (let i = 0; i < count; i++) {
		const from = i / count;
		const to = (i + 1) / count;
		const band = [
			point(frontLeft, backLeft, from),
			point(frontLeft, backLeft, to),
			point(frontRight, backRight, to),
			point(frontRight, backRight, from)
		];
		const low = Math.min(...band.map((point) => section(sweep, point).bottom));
		if (!(upperM(band) < low)) return false;
	}
	return true;
}

function validateFacingThreshold(minimum: number | undefined) {
	if (minimum !== undefined && (!Number.isFinite(minimum) || minimum <= 0 || minimum > 1))
		throw new RangeError('Expected a positive pedestrian facing threshold up to 1');
}

function spanClearance(
	obstacles: readonly VerticalSolid[],
	terrainUpperM: VerticalMatchInput['terrainUpperM']
) {
	const solidIndex = createPolygonIndex(obstacles);
	return (span: VerticalSpan, spans: readonly VerticalSpan[]) => {
		if (solidIndex.someCandidate(span.sweep.outline, (solid) => obstructs(span.sweep, solid)))
			return false;
		if (spans.some(({ sweep }) => obstructs(span.sweep, sweep))) return false;
		return clearsTerrain(span, terrainUpperM);
	};
}

/** Fully rematches the supplied active snapshot in role, distance and canonical pair order.
 * Each accepted span reserves both endpoints and both openings together. */
export function createVerticalMatches({
	owners,
	ports,
	obstacles,
	terrainUpperM,
	oneSpanPerPair = false,
	minimumPeopleNormalDot
}: VerticalMatchInput) {
	validateFacingThreshold(minimumPeopleNormalDot);
	const clears = spanClearance(obstacles, terrainUpperM);
	const reserved = new Set<string>();
	const coreFaces = new Map<string, number>();
	const core = (port: BuildingPort) => encodeKey([port.object.owner, port.cellId]);
	const spans: VerticalSpan[] = [];
	const openings: PortOpening[] = [];
	const live = ports.filter((port) => port.state === 'exposed' && owners.has(port.object.owner));
	const connected = new Set<string>();
	for (const { span, openings: pair } of proposals(live, oneSpanPerPair, minimumPeopleNormalDot)) {
		const pairId = oneSpanPerPair
			? encodeKey(span.ports.map(({ object }) => object.owner).sort())
			: undefined;
		if (pairId !== undefined && connected.has(pairId)) continue;
		if (
			span.ports.some(
				(port) =>
					reserved.has(port.id) ||
					(coreFaces.has(core(port)) && coreFaces.get(core(port)) !== port.side)
			)
		)
			continue;
		if (!clears(span, spans)) continue;
		for (const port of span.ports) {
			reserved.add(port.id);
			coreFaces.set(core(port), port.side);
		}
		if (pairId !== undefined) connected.add(pairId);
		openings.push(...pair);
		spans.push(span);
	}
	return { spans, openings, reserved };
}
