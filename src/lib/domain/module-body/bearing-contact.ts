import {
	dotProduct,
	isPointInsideSimpleRing,
	measureOffsetDot,
	measurePolygon,
	type Vec3
} from '../../core/geometry';
import { clipToOutline } from '../material';
import { readBodyPatchTriangles, type ModuleBody, type ModulePort } from './body';

/** Tests the complete convex footprint against the body's outward, coplanar material faces. */
export function hasBearingMaterial(
	{ patches }: ModuleBody,
	{ frame: { origin, normal, u, v } }: ModulePort,
	ring: readonly Vec3[],
	toleranceM: number
) {
	const project = (point: Vec3) =>
		[measureOffsetDot(u, origin, point), measureOffsetDot(v, origin, point)] as const;
	const footprint = ring.map(project);
	const area = measurePolygon(footprint).area;
	const outline = area > 0 ? footprint : footprint.toReversed();
	const facing = patches.filter(
		(patch) =>
			dotProduct(patch.normal, normal) >= 1 - toleranceM &&
			patch.inset.every((p) => Math.abs(measureOffsetDot(normal, origin, p)) <= toleranceM)
	);
	const { centroid } = measurePolygon(outline);
	if (
		centroid &&
		facing.some(({ holes }) =>
			holes?.some((hole) => isPointInsideSimpleRing(centroid, hole.map(project)))
		)
	)
		return false;
	const covered = facing.reduce((sum, patch) => {
		return (
			sum +
			readBodyPatchTriangles(patch).reduce(
				(total, triangle) =>
					total + Math.abs(measurePolygon(clipToOutline(triangle.map(project), outline)).area),
				0
			)
		);
	}, 0);
	return Math.abs(area) > 0 && Math.abs(area) - covered <= toleranceM * toleranceM;
}
