import { readVertexMean, type Vec2, type Vec3 } from '../../core/geometry';
import { defaults } from '../../../config/house-dress';
import { readWallFrame as side } from './wall';
import type { RoofShape } from './styles';
import type { DressFaces } from './solids';

const { domeRings, wedgeLowRatio } = defaults;

const lift = (points: readonly Vec2[], elevationM: number): Vec3[] =>
	points.map(([east, north]) => [east, north, elevationM]);

/** A closed prism between two heights. */
export function buildPrismFaces(points: readonly Vec2[], base: number, top: number): DressFaces {
	const low = lift(points, base);
	const high = lift(points, top);
	const vertexCount = points.length;
	return [
		[...low].reverse(),
		high,
		...points.map((_, vertexIndex) => [
			low[vertexIndex],
			low[(vertexIndex + 1) % vertexCount],
			high[(vertexIndex + 1) % vertexCount],
			high[vertexIndex]
		])
	];
}

/** A closed solid whose rings shrink toward the polygon's center as the profile gives
 * a scale and a height share as the rise fraction goes from 0 to 1, ending in an apex. */
function lathe(
	points: readonly Vec2[],
	base: number,
	rise: number,
	rings: number,
	profile: (riseFraction: number) => Vec2
): DressFaces {
	const [centerEast, centerNorth] = readVertexMean(points);
	const ring = (riseFraction: number) => {
		const [scale, share] = profile(riseFraction);
		return points.map(([east, north]): Vec3 => [
			centerEast + (east - centerEast) * scale,
			centerNorth + (north - centerNorth) * scale,
			base + rise * share
		]);
	};
	const levels = Array.from({ length: rings }, (_, ringIndex) => ring(ringIndex / rings));
	const apex: Vec3 = [centerEast, centerNorth, base + rise];
	const vertexCount = points.length;
	const faces: DressFaces = [[...levels[0]].reverse()];
	levels.forEach((low, ringIndex) => {
		const high = levels[ringIndex + 1];
		for (let vertexIndex = 0; vertexIndex < vertexCount; vertexIndex += 1) {
			const nextVertexIndex = (vertexIndex + 1) % vertexCount;
			faces.push(
				high
					? [low[vertexIndex], low[nextVertexIndex], high[nextVertexIndex], high[vertexIndex]]
					: [low[vertexIndex], low[nextVertexIndex], apex]
			);
		}
	});
	return faces;
}

/** A dome of the given rise over the polygon. */
export function dome(points: readonly Vec2[], base: number, rise: number): DressFaces {
	return lathe(points, base, rise, domeRings, (riseFraction) => [
		Math.cos((riseFraction * Math.PI) / 2),
		Math.sin((riseFraction * Math.PI) / 2)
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
	const { a: edgeStart, normal } = side(points, /* Exact arithmetic: first edge of the wedge. */ 0);
	const depth = Math.max(
		...points.map(
			([east, north]) => -((east - edgeStart[0]) * normal[0] + (north - edgeStart[1]) * normal[1])
		)
	);
	const height = ([east, north]: Vec2) =>
		base +
		rise *
			(wedgeLowRatio +
				(1 - wedgeLowRatio) *
					(-((east - edgeStart[0]) * normal[0] + (north - edgeStart[1]) * normal[1]) / depth));
	const low = lift(points, base);
	const high = points.map((point): Vec3 => [point[0], point[1], height(point)]);
	const vertexCount = points.length;
	return [
		[...low].reverse(),
		high,
		...points.map((_, vertexIndex) => [
			low[vertexIndex],
			low[(vertexIndex + 1) % vertexCount],
			high[(vertexIndex + 1) % vertexCount],
			high[vertexIndex]
		])
	];
}

const roofShapes = { wedge, cone, dome } as const;

export function buildRoofFaces(
	roofShape: RoofShape,
	outline: readonly Vec2[],
	elevationM: number,
	riseM: number
): DressFaces {
	return roofShape === 'flat' ? [] : roofShapes[roofShape](outline, elevationM, riseM);
}
