import { readVertexMean, type Vec2 } from '../../core/geometry';
import { defaults } from '../../../config/house-dress';
import { readWallFrame as side } from './wall';

import type { DressFillType } from './styles';

const { curveSegments, chamferShareRatio, insetLimitRatio } = defaults;

/** Shortest distance in meters from the vertex average of a convex polygon to its sides. */
export function inradius(points: readonly Vec2[]): number {
	const [centerEast, centerNorth] = readVertexMean(points);
	return Math.min(
		...points.map((_, vertexIndex) => {
			const { a: edgeStart, normal } = side(points, vertexIndex);
			return (edgeStart[0] - centerEast) * normal[0] + (edgeStart[1] - centerNorth) * normal[1];
		})
	);
}

function clip(polygon: readonly Vec2[], edgeStart: Vec2, normal: Vec2, distance: number): Vec2[] {
	const depth = ([east, north]: Vec2) =>
		(east - edgeStart[0]) * normal[0] + (north - edgeStart[1]) * normal[1] + distance;
	const result: Vec2[] = [];
	polygon.forEach((vertex, vertexIndex) => {
		const nextVertex = polygon[(vertexIndex + 1) % polygon.length];
		const [vertexDepth, nextVertexDepth] = [depth(vertex), depth(nextVertex)];
		if (vertexDepth <= 0) result.push(vertex);
		if (vertexDepth * nextVertexDepth < 0) {
			const crossingShare = vertexDepth / (vertexDepth - nextVertexDepth);
			result.push([
				vertex[0] + (nextVertex[0] - vertex[0]) * crossingShare,
				vertex[1] + (nextVertex[1] - vertex[1]) * crossingShare
			]);
		}
	});
	return result;
}

/** The convex counterclockwise polygon with every side moved inward by `distance` meters, as the
 * intersection of the moved half-planes; sides that vanish drop out. Empty when nothing remains. */
export function inset(points: readonly Vec2[], distance: number): Vec2[] {
	return insetSides(
		points,
		points.map(() => distance)
	);
}

/** The convex counterclockwise polygon with each side moved inward by its corresponding distance meters; empty
 * when nothing remains. */
export function insetSides(points: readonly Vec2[], distances: readonly number[]): Vec2[] {
	let polygon: Vec2[] = [...points];
	points.forEach((_, vertexIndex) => {
		const { a: edgeStart, normal } = side(points, vertexIndex);
		polygon = clip(polygon, edgeStart, normal, distances[vertexIndex] ?? 0);
	});
	return polygon.length < 3 || doubleArea(polygon) <= 0 ? [] : polygon;
}

// Exact arithmetic: twice the signed area from the first point.
function doubleArea(points: readonly Vec2[]): number {
	let sum = 0;
	for (let vertexIndex = 1; vertexIndex + 1 < points.length; vertexIndex += 1) {
		const [originEast, originNorth] = points[0];
		sum +=
			(points[vertexIndex][0] - originEast) * (points[vertexIndex + 1][1] - originNorth) -
			(points[vertexIndex + 1][0] - originEast) * (points[vertexIndex][1] - originNorth);
	}
	return sum;
}

/** A convex polygon inset by `gap` with corners rounded to `radius`: the polygon inset by
 * gap + radius and grown back by radius along arcs, so it stays inside the original. The radius
 * halves until the inner polygon keeps an area. */
export function rounded(points: readonly Vec2[], gap: number, radius: number): Vec2[] {
	let roundingRadius = radius;
	let core = inset(points, gap + roundingRadius);
	while (!core.length && roundingRadius > Number.EPSILON) {
		roundingRadius /= /* Exact arithmetic: bisect the rounding radius. */ 2;
		core = inset(points, gap + roundingRadius);
	}
	if (!core.length) return inset(points, gap);
	const vertexCount = core.length;
	const steps = Math.max(1, Math.round(curveSegments / vertexCount));
	return core
		.flatMap(([east, north], vertexIndex) => {
			const from = side(core, (vertexIndex + vertexCount - 1) % vertexCount).normal;
			const to = side(core, vertexIndex).normal;
			const startAngle = Math.atan2(from[1], from[0]);
			let sweep = Math.atan2(to[1], to[0]) - startAngle;
			if (sweep < 0) sweep += 2 * Math.PI;
			return Array.from({ length: steps + 1 }, (_, stepIndex): Vec2 => {
				const angle = startAngle + (sweep * stepIndex) / steps;
				return [east + roundingRadius * Math.cos(angle), north + roundingRadius * Math.sin(angle)];
			});
		})
		.filter(
			(point, stepIndex, all) =>
				stepIndex === 0 ||
				Math.hypot(point[0] - all[stepIndex - 1][0], point[1] - all[stepIndex - 1][1]) >
					Number.EPSILON * (1 + Math.abs(point[0]))
		);
}

/** A convex polygon inset by `gap` with each corner cut back by `cut` meters along its sides. */
export function chamfered(points: readonly Vec2[], gap: number, cut: number): Vec2[] {
	const core = inset(points, gap);
	const vertexCount = core.length;
	return core.flatMap((point, vertexIndex) => {
		const toward = (other: Vec2): Vec2 => {
			const [deltaEast, deltaNorth] = [other[0] - point[0], other[1] - point[1]];
			const share = Math.min(
				defaults.chamferMaximumEdgeShareRatio,
				cut / Math.hypot(deltaEast, deltaNorth)
			);
			return [point[0] + deltaEast * share, point[1] + deltaNorth * share];
		};
		return [
			toward(core[(vertexIndex + vertexCount - 1) % vertexCount]),
			toward(core[(vertexIndex + 1) % vertexCount])
		];
	});
}

export function measureInsetDistance(outline: readonly Vec2[], gapM: number): number {
	return Math.min(gapM, inradius(outline) * insetLimitRatio);
}

export function measureInsetShare(outline: readonly Vec2[], gapM: number): number {
	return Math.min(gapM / inradius(outline), insetLimitRatio);
}

export function createShapedOutline(
	fillType: DressFillType,
	outline: readonly Vec2[],
	gapM: number,
	roundShareRatio: number
): Vec2[] {
	const gap = measureInsetDistance(outline, gapM);
	let shape: Vec2[];
	switch (fillType) {
		case 'round':
		case 'capsule':
		case 'pod':
			shape = rounded(outline, gap, roundShareRatio * Math.max(0, inradius(outline) - gap));
			break;
		case 'chamfer':
			shape = chamfered(outline, gap, chamferShareRatio * inradius(outline));
			break;
		default:
			shape = inset(outline, gap);
	}
	return shape.length < 3 ? [...outline] : shape;
}
