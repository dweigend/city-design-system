import { readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import { defaults } from '../../../config/house-dress';
import { readWallFrame as side } from './wall';
import type { RoofKind } from './styles';
import type { DressFaces } from './solids';

const { domeRings, wedgeLowRatio } = defaults;

const lift = (points: readonly Vec2[], z: number): Vec3[] => points.map(([x, y]) => [x, y, z]);

/** A closed prism between two heights. */
export function buildPrismFaces(points: readonly Vec2[], base: number, top: number): DressFaces {
	const low = lift(points, base);
	const high = lift(points, top);
	const n = points.length;
	return [
		[...low].reverse(),
		high,
		...points.map((_, i) => [low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]])
	];
}

/** A closed solid whose rings shrink toward the polygon's centre as `profile(t)` gives
 * [scale, height share] for t from 0 to 1, ending in an apex. */
function lathe(
	points: readonly Vec2[],
	base: number,
	rise: number,
	rings: number,
	profile: (t: number) => Vec2
): DressFaces {
	const [cx, cy] = readVertexMean(points);
	const ring = (t: number) => {
		const [scale, share] = profile(t);
		return points.map(([x, y]): Vec3 => [
			cx + (x - cx) * scale,
			cy + (y - cy) * scale,
			base + rise * share
		]);
	};
	const levels = Array.from({ length: rings }, (_, k) => ring(k / rings));
	const apex: Vec3 = [cx, cy, base + rise];
	const n = points.length;
	const faces: DressFaces = [[...levels[0]].reverse()];
	levels.forEach((low, k) => {
		const high = levels[k + 1];
		for (let i = 0; i < n; i += 1) {
			const j = (i + 1) % n;
			faces.push(high ? [low[i], low[j], high[j], high[i]] : [low[i], low[j], apex]);
		}
	});
	return faces;
}

/** A dome of the given rise over the polygon. */
export function dome(points: readonly Vec2[], base: number, rise: number): DressFaces {
	return lathe(points, base, rise, domeRings, (t) => [
		Math.cos((t * Math.PI) / 2),
		Math.sin((t * Math.PI) / 2)
	]);
}

/** A cone of the given rise over the polygon. */
function cone(points: readonly Vec2[], base: number, rise: number): DressFaces {
	return lathe(
		points,
		base,
		rise,
		/* Exact arithmetic: one interval from base to apex. */ 1,
		() => /* Exact arithmetic: unit profile at the base. */ [1, 0]
	);
}

/** A mono-pitch wedge rising away from the polygon's first side. */
function wedge(points: readonly Vec2[], base: number, rise: number): DressFaces {
	const { a, normal } = side(points, /* Exact arithmetic: first edge of the wedge. */ 0);
	const depth = Math.max(
		...points.map(([x, y]) => -((x - a[0]) * normal[0] + (y - a[1]) * normal[1]))
	);
	const height = ([x, y]: Vec2) =>
		base +
		rise *
			(wedgeLowRatio +
				(1 - wedgeLowRatio) * (-((x - a[0]) * normal[0] + (y - a[1]) * normal[1]) / depth));
	const low = lift(points, base);
	const high = points.map((point): Vec3 => [point[0], point[1], height(point)]);
	const n = points.length;
	return [
		[...low].reverse(),
		high,
		...points.map((_, i) => [low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]])
	];
}

const roofShapes = { wedge, cone, dome } as const;

export function buildRoofFaces(
	kind: RoofKind,
	outline: readonly Vec2[],
	elevationM: number,
	riseM: number
): DressFaces {
	return kind === 'flat' ? [] : roofShapes[kind](outline, elevationM, riseM);
}
