import { defaults } from '../../../config/spatial-sampling';
import {
	distance,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	isSimplePolygon,
	measurePointSegmentDistance,
	readDyadicIntegers,
	type Vec2
} from '../geometry';
import type { Random } from '../random';
import { readLaguerreCells, type LaguerreCell } from './laguerre';

export type SamplingPolygon = Readonly<{
	outline: readonly Vec2[];
	holes?: readonly (readonly Vec2[])[];
}>;
export type SamplingWeight = Readonly<{ radius: number; clearance?: number }>;
export type PowerSamplingOptions = Readonly<{ candidateCount?: number; includeCells?: boolean }>;
export type PowerSample = Readonly<{ at: Vec2; weightIndex: number }>;
type Rejection = 'outside' | 'hole' | 'edge-clearance' | 'spacing';
type Impossibility = 'clearance-exceeds-extent' | 'disk-area-exceeds-polygon';
export type PowerSamplingReport = Readonly<{
	placedCount: number;
	targetCount: number;
	unplacedWeightIndices: readonly number[];
	rejections: Readonly<Record<Rejection, number>>;
	unplacedReason: Impossibility | 'search-exhausted' | null;
	impossible: boolean;
}>;
export type PowerSamplingResult = Readonly<{
	points: readonly PowerSample[];
	report: PowerSamplingReport;
	cells?: readonly LaguerreCell[];
}>;

type SiteWeight = Readonly<{ radius: number; clearance: number; weightIndex: number }>;
type PlacedSite = PowerSample & SiteWeight;

function readExtent(outline: readonly Vec2[]) {
	let [minX, minY] = outline[0];
	let [maxX, maxY] = outline[0];
	for (const [x, y] of outline) {
		minX = Math.min(minX, x);
		maxX = Math.max(maxX, x);
		minY = Math.min(minY, y);
		maxY = Math.max(maxY, y);
	}
	const width = maxX - minX;
	const height = maxY - minY;
	if (!Number.isFinite(width ** 2 + height ** 2) || width ** 2 === 0 || height ** 2 === 0)
		throw new RangeError('Polygon extent is outside the Float64 squared-distance range');
	return { minX, minY, maxX, maxY, width, height };
}

function readImpossibility(
	rings: readonly (readonly Vec2[])[],
	weights: readonly SiteWeight[],
	{ minX, minY, maxX, maxY }: ReturnType<typeof readExtent>
): Impossibility | null {
	// Exact dyadics make the proof independent of floating-point area and extent roundoff.
	const { integers } = readDyadicIntegers([
		minX,
		minY,
		maxX,
		maxY,
		...weights.map(({ clearance }) => clearance),
		...weights.map(({ clearance, radius }) => Math.min(clearance, radius)),
		...rings.flatMap((ring) => ring.flatMap(([x, y]) => [x, y]))
	]);
	const [left, bottom, right, top, ...values] = integers;
	const twice = /* Exact arithmetic: diameter and doubled area. */ 2n;
	const width = right - left;
	const height = top - bottom;
	if (values.slice(0, weights.length).some((r) => twice * r > width || twice * r > height))
		return 'clearance-exceeds-extent';
	const disks = values.slice(weights.length, weights.length + weights.length);
	let index = weights.length + weights.length;
	let area = 0n;
	for (const ring of rings) {
		let signed = 0n;
		const start = index;
		for (let vertex = 0; vertex < ring.length; vertex++) {
			const next = vertex + 1 === ring.length ? start : index + Number(twice);
			signed += values[index] * values[next + 1] - values[index + 1] * values[next];
			index += Number(twice);
		}
		const magnitude = signed < 0n ? -signed : signed;
		area += ring === rings[0] ? magnitude : -magnitude;
	}
	// pi > 3. Contained disks of radius min(clearance, radius) must have disjoint interiors.
	const lowerBound = /* Exact arithmetic: twice the integer lower bound on pi. */ 6n;
	return lowerBound * disks.reduce((sum, r) => sum + r * r, 0n) > area
		? 'disk-area-exceeds-polygon'
		: null;
}

function readDart(
	at: Vec2,
	weight: SiteWeight,
	outline: readonly Vec2[],
	holes: readonly (readonly Vec2[])[],
	edges: readonly (readonly [Vec2, Vec2])[],
	placed: readonly PlacedSite[]
): Rejection | number {
	if (!isPointInsideSimpleRing(at, outline)) return 'outside';
	if (holes.some((hole) => isPointInsideSimpleRing(at, hole))) return 'hole';
	if (
		edges.some(([a, b]) => {
			if (weight.clearance === 0) return isSegmentIntersection(a, b, at, at);
			return measurePointSegmentDistance(at, a, b) < weight.clearance;
		})
	)
		return 'edge-clearance';
	let power = Infinity;
	for (const other of placed) {
		const spacing = distance(at, other.at);
		if (spacing === 0 || spacing < weight.radius + other.radius) return 'spacing';
		power = Math.min(power, spacing ** 2 - other.radius ** 2);
	}
	return power;
}

function drawSites(
	rings: readonly (readonly Vec2[])[],
	extent: ReturnType<typeof readExtent>,
	ordered: readonly SiteWeight[],
	rng: Random,
	candidateCount: number
) {
	const [outline, ...holes] = rings;
	const edges = rings.flatMap((ring) =>
		ring.map((point, index) => [point, ring[(index + 1) % ring.length]] as const)
	);
	const zero = /* Exact arithmetic: initial rejection tally. */ 0;
	const rejections = { outside: zero, hole: zero, 'edge-clearance': zero, spacing: zero };
	const placed: PlacedSite[] = [];
	for (const weight of ordered) {
		let best: Vec2 | undefined;
		let bestPower = -Infinity;
		for (let index = 0; index < candidateCount; index++) {
			const at: Vec2 = [
				extent.minX + rng.number() * extent.width,
				extent.minY + rng.number() * extent.height
			];
			// Check the returned Float64 coordinates, including any rounding at the world offset.
			const result = readDart(at, weight, outline, holes, edges, placed);
			if (typeof result === 'string') {
				rejections[result]++;
			} else if (result > bestPower) {
				best = at;
				bestPower = result;
			}
		}
		if (best) placed.push({ ...weight, at: best });
	}
	placed.sort((a, b) => a.weightIndex - b.weightIndex);
	return { placed, rejections };
}

function readCandidateCount(value: number | undefined): number {
	const count = value ?? defaults.powerSamplingCandidateCount;
	if (!Number.isSafeInteger(count) || count < 1)
		throw new RangeError('Expected a positive safe integer dart count');
	return count;
}

export function drawPowerSamples(
	{ outline, holes = [] }: SamplingPolygon,
	weights: readonly SamplingWeight[],
	rng: Random,
	options: PowerSamplingOptions = {}
): PowerSamplingResult {
	const candidateCount = readCandidateCount(options.candidateCount);
	if (!isSimplePolygon(outline, holes)) throw new RangeError('Expected a simple sampling polygon');
	const extent = readExtent(outline);
	const ordered = Array.from(weights, ({ radius, clearance = radius }, weightIndex) => {
		if (
			![radius, clearance].every(
				(value) => Number.isFinite(value) && value >= 0 && Number.isFinite(value ** 2)
			)
		)
			throw new RangeError('Expected nonnegative sampling radii and clearances in Float64 range');
		return { radius, clearance, weightIndex };
	}).sort(
		(a, b) => b.clearance - a.clearance || b.radius - a.radius || a.weightIndex - b.weightIndex
	);
	const rings = [outline, ...holes];
	const proof = readImpossibility(rings, ordered, extent);
	const { placed, rejections } = drawSites(rings, extent, ordered, rng, candidateCount);
	const points = placed.map(({ at, weightIndex }) => ({ at, weightIndex }));
	const placedIndices = new Set(points.map(({ weightIndex }) => weightIndex));
	const unplacedWeightIndices = weights.flatMap((_, index) =>
		placedIndices.has(index) ? [] : [index]
	);
	const report: PowerSamplingReport = {
		placedCount: points.length,
		targetCount: weights.length,
		unplacedWeightIndices,
		rejections,
		impossible: proof !== null,
		unplacedReason: unplacedWeightIndices.length === 0 ? null : (proof ?? 'search-exhausted')
	};
	if (!options.includeCells) return { points, report };
	return { points, report, cells: readLaguerreCells(rings, placed) };
}
