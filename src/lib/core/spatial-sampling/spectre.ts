import { defaults } from '../../../config/spatial-sampling';
import { isFiniteVector, type Vec2 } from '../geometry';
import {
	createHierarchy,
	identity,
	readXY,
	turnAngle,
	type LatticePoint
} from './spectre-hierarchy';
import { readPatch, type Leaf } from './spectre-patch';

export type SpectreBounds = Readonly<{ min: Vec2; max: Vec2 }>;
export type SpectreOptions = Readonly<{ maxDepth?: number }>;
export type SpectreEdge = Readonly<{ start: Vec2; controlA: Vec2; controlB: Vec2; end: Vec2 }>;
export type SpectreTile = Readonly<{
	vertices: readonly Vec2[];
	edges: readonly SpectreEdge[];
	translation: Vec2;
	rotation: number;
}>;

// A fixed smooth, centrally symmetric edge curve (Smith et al., Lemma 2.1).
// Control points are at 1/3 and 2/3 of the chord with opposite 1/16 normal offsets.
const curveDenominator = /* Exact arithmetic: common denominator of thirds and sixteenths. */ 48;
const along = /* Exact arithmetic: one third in units of 1/48. */ 16;
const across = /* Exact arithmetic: one sixteenth in units of 1/48. */ 3;
const curveReach = across / curveDenominator;
const xyArity = /* Exact arithmetic: XY vector dimension. */ 2;

function control(from: LatticePoint, to: LatticePoint, world: (point: Vec2) => Vec2): Vec2 {
	const [[ax, bx], [ay, by]] = from;
	const [[cx, dx], [cy, dy]] = to;
	const mix = (a: number, b: number, u: number, v: number) =>
		a * (curveDenominator - along) + b * along + (u - v) * across;
	const [x, y] = readXY([
		[mix(ax, cx, ay, cy), mix(bx, dx, by, dy)],
		[mix(ay, cy, cx, ax), mix(by, dy, dx, bx)]
	]);
	return world([x / curveDenominator, y / curveDenominator]);
}

function readTile(leaf: Leaf, world: (point: Vec2) => Vec2): SpectreTile {
	if (leaf.pose.flip) throw new Error('Spectre substitution emitted a reflected tile');
	const corners = leaf.xy.map(world);
	const edges = corners.map((start, index): SpectreEdge => {
		const next = (index + 1) % corners.length;
		const from = leaf.ring[index];
		const to = leaf.ring[next];
		return {
			start,
			controlA: control(from, to, world),
			controlB: control(to, from, world),
			end: corners[next]
		};
	});
	return {
		vertices: corners,
		edges,
		translation: world(readXY(leaf.pose.offset)),
		rotation: leaf.pose.turn * turnAngle
	};
}

function readWindow({ min, max }: SpectreBounds, scale: number) {
	if (!isFiniteVector(min, xyArity) || !isFiniteVector(max, xyArity))
		throw new RangeError('Expected finite XY bounds');
	const width = max[0] - min[0];
	const height = max[1] - min[1];
	if (width < 0 || height < 0 || !Number.isFinite(width + height))
		throw new RangeError('Expected ordered XY bounds with finite extents');
	const half = /* Exact arithmetic: midpoint and half extents. */ 2;
	const x = min[0] + width / half;
	const y = min[1] + height / half;
	const magnitude = Math.max(Math.abs(x), Math.abs(y), width, height, scale);
	if (
		!Number.isFinite(scale) ||
		scale <= 0 ||
		scale * curveReach <= Math.max(magnitude * Number.EPSILON, Number.MIN_VALUE)
	)
		throw new RangeError('Spectre scale is outside the Float64 range at these bounds');
	return { x, y, halfWidth: width / scale / half, halfHeight: height / scale / half };
}

export function createSpectreTiling(
	bounds: SpectreBounds,
	scale: number,
	{ maxDepth = defaults.spectreMaxDepth }: SpectreOptions = {}
): readonly SpectreTile[] {
	if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > defaults.spectreMaxDepth)
		throw new RangeError('Spectre substitution depth is outside its supported range');
	const { x, y, halfWidth, halfHeight } = readWindow(bounds, scale);
	const half = /* Exact arithmetic: two substitution frame orientations. */ 2;
	const hierarchy = createHierarchy(maxDepth);
	for (let depth = 0; depth <= maxDepth; depth++) {
		const patch = readPatch(
			hierarchy,
			depth,
			{ ...identity, flip: depth % half !== 0 },
			[halfWidth, halfHeight],
			curveReach
		);
		if (!patch) continue;
		const [cx, cy] = patch.center;
		const world = ([u, v]: Vec2): Vec2 => [(u - cx) * scale + x, (v - cy) * scale + y];
		const tiles = patch.leaves.map((leaf) => readTile(leaf, world));
		if (
			tiles.some((tile) =>
				tile.edges.some(
					({ start, controlA, controlB, end }) =>
						![start, controlA, controlB, end].every((point) => isFiniteVector(point, xyArity))
				)
			)
		)
			throw new RangeError('Spectre coordinates are outside the Float64 range');
		return tiles;
	}
	throw new RangeError('Spectre substitution budget cannot cover the requested bounds');
}
