import { distance, interpolation, type Vec2, type Vec3 } from '../../core/geometry';
import { readRibbonRim } from '../../core/mesh';
import { accessDeckThicknessM } from '../../domain/movement-network';
import type { CityTerrainSampler } from '../city-site';
import { defaults } from '../../../config/city-movement';
import type { TerrainSurfaceBound } from './terrain-bound';

type DeckPoint = { point: Vec3; at: number };
type Patch = readonly [DeckPoint, DeckPoint, DeckPoint];

function run(p: DeckPoint, q: DeckPoint) {
	return Math.hypot(p.point[0] - q.point[0], p.point[1] - q.point[1]);
}

function longestEdge([a, b, c]: Patch): Patch {
	const ab = run(a, b);
	const bc = run(b, c);
	const ca = run(c, a);
	if (ab >= bc && ab >= ca) return [a, b, c];
	return bc >= ca ? [b, c, a] : [c, a, b];
}

function enclosingStrip([ax, ay]: Vec3, [bx, by]: Vec3, [cx, cy]: Vec3) {
	const minX = Math.min(ax, bx, cx);
	const maxX = Math.max(ax, bx, cx);
	const minY = Math.min(ay, by, cy);
	const maxY = Math.max(ay, by, cy);
	const width = maxX - minX;
	const depth = maxY - minY;
	const center: Vec2 = [(minX + maxX) / 2, (minY + maxY) / 2];
	const [x, y] = center;
	const start: Vec2 = width >= depth ? [minX, y] : [x, minY];
	const end: Vec2 = width >= depth ? [maxX, y] : [x, maxY];
	return {
		start,
		end,
		center,
		halfWidth: Math.min(width, depth) / 2,
		radius: distance(center, [maxX, maxY]),
		size: Math.max(width, depth)
	};
}

/** Certifies both triangles of every ribbon strip. Refines uncertain patches with a smaller
 * enclosing strip so the terrain bound accounts for mitered edges and sloping approaches.
 * The profile survey separately reserves freeboard over the sampled channel. */
export function bridgeClears(
	profile: readonly DeckPoint[],
	length: number,
	sampleGround: CityTerrainSampler,
	surfaceUpperM: TerrainSurfaceBound
) {
	const { bridgeAbutmentLengthM, bridgeSeatToleranceM, bridgeClearanceResolutionM } = defaults;
	function certify(patch: Patch): boolean {
		const [first, second, third] = patch;
		const { start, end, center, halfWidth, radius, size } = enclosingStrip(
			first.point,
			second.point,
			third.point
		);
		const low = Math.min(first.point[2], second.point[2], third.point[2]);
		const seat = Math.min(
			1,
			Math.max(first.at, second.at, third.at) / bridgeAbutmentLengthM,
			(length - Math.min(first.at, second.at, third.at)) / bridgeAbutmentLengthM,
			length / (2 * bridgeAbutmentLengthM)
		);
		const dry = sampleGround(...center).waterClearance > radius;
		const clearance = dry
			? low - accessDeckThicknessM * seat + bridgeSeatToleranceM * (1 - seat)
			: low - accessDeckThicknessM;
		if (surfaceUpperM(start, end, halfWidth) <= clearance) return true;
		if (size <= bridgeClearanceResolutionM) return false;
		const [a, b, c] = longestEdge(patch);
		const middle = {
			point: interpolation(
				a.point,
				b.point,
				/* Exact arithmetic: midpoint of the split edge. */ 0.5
			),
			at: (a.at + b.at) / 2
		};
		return certify([a, middle, c]) && certify([middle, b, c]);
	}

	const deck = profile.map(({ point }) => point);
	const width = defaults.bridgeWidthM;
	const rims = deck.map((_, i) => readRibbonRim(deck, i, width, accessDeckThicknessM));
	return rims.slice(1).every(([nextLeft, nextRight], i) => {
		const [left, right] = rims[i];
		const start = profile[i].at;
		const end = profile[i + 1].at;
		const a = { point: left, at: start };
		const b = { point: right, at: start };
		const c = { point: nextRight, at: end };
		const d = { point: nextLeft, at: end };
		// The underside ribbon face runs right to left around each ring.
		return certify([b, a, d]) && certify([b, d, c]);
	});
}
