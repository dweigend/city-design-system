import { defaults } from '../../../config/house-dress';
import type { Vec2 } from '../../core/geometry';
import { buildPrismFaces } from './roofs';
import type { DressFaces } from './solids';
import { readWallFrame as side } from './wall';

const { parapetHeightM, rimWidthM } = defaults;

/** The inner corner of a rim of `rimWidthM` along a counter-clockwise outline: the corner moved
 * inward along the bisector, so neighboring rim sides meet in a miter inside the outline. */
// Exact arithmetic: unit outward normals of the two sides meeting at the corner.
function miter(outline: readonly Vec2[], cornerIndex: number): Vec2 {
	const vertexCount = outline.length;
	const [incomingNormal, outgoingNormal] = [
		side(outline, (cornerIndex + vertexCount - 1) % vertexCount).normal,
		side(outline, cornerIndex).normal
	];
	const scale =
		rimWidthM /
		Math.max(
			1 + incomingNormal[0] * outgoingNormal[0] + incomingNormal[1] * outgoingNormal[1],
			1 / 2
		);
	return [
		outline[cornerIndex][0] - (incomingNormal[0] + outgoingNormal[0]) * scale,
		outline[cornerIndex][1] - (incomingNormal[1] + outgoingNormal[1]) * scale
	];
}

/** A parapet rim along one side of a flat roof outline: the band between the side and its mitered
 * inner line, standing on the roof at the given elevation. */
// Exact arithmetic: index arithmetic of a reversed ring.
export function buildRoofRim(
	outline: readonly Vec2[],
	edgeIndex: number,
	elevationM: number
): DressFaces {
	const ring = signedArea(outline) < 0 ? [...outline].reverse() : outline;
	const vertexCount = outline.length;
	const cornerIndex =
		signedArea(outline) < 0
			? (2 * vertexCount -
					/* Exact arithmetic: reverse corner indices relative to the chosen edge. */ 2 -
					edgeIndex) %
				vertexCount
			: edgeIndex;
	const nextCornerIndex = (cornerIndex + 1) % ring.length;
	return buildPrismFaces(
		[
			ring[cornerIndex],
			ring[nextCornerIndex],
			miter(ring, nextCornerIndex),
			miter(ring, cornerIndex)
		],
		elevationM,
		elevationM + parapetHeightM
	);
}

// Exact arithmetic: the shoelace sum; positive for a counter-clockwise outline.
function signedArea(outline: readonly Vec2[]) {
	return outline.reduce((sum, [east, north], edgeIndex) => {
		const [nextEast, nextNorth] = outline[(edgeIndex + 1) % outline.length];
		return sum + east * nextNorth - nextEast * north;
	}, 0);
}
