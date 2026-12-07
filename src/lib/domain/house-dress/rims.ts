import { defaults } from '../../../config/house-dress';
import type { Vec2 } from '../../core/geometry';
import { buildPrismFaces } from './roofs';
import type { DressFaces } from './solids';
import { readWallFrame as side } from './wall';

const { parapetHeightM, rimWidthM } = defaults;

/** The inner corner k of a rim of `rimWidthM` along a counter-clockwise outline: the corner moved
 * inward along the bisector, so neighboring rim sides meet in a miter inside the outline. */
// Exact arithmetic: unit outward normals of the two sides meeting at the corner.
function miter(outline: readonly Vec2[], k: number): Vec2 {
	const n = outline.length;
	const [a, b] = [side(outline, (k + n - 1) % n).normal, side(outline, k).normal];
	const scale = rimWidthM / Math.max(1 + a[0] * b[0] + a[1] * b[1], 1 / 2);
	return [outline[k][0] - (a[0] + b[0]) * scale, outline[k][1] - (a[1] + b[1]) * scale];
}

/** A parapet rim along side i of a flat roof outline: the band between the side and its mitered
 * inner line, standing on the roof at height z. */
// Exact arithmetic: index arithmetic of a reversed ring.
export function buildRoofRim(outline: readonly Vec2[], i: number, z: number): DressFaces {
	const ring = signedArea(outline) < 0 ? [...outline].reverse() : outline;
	const n = outline.length;
	const k =
		signedArea(outline) < 0
			? (2 * n -
					/* Exact arithmetic: reverse corner indices relative to the chosen edge. */ 2 -
					i) %
				n
			: i;
	const j = (k + 1) % ring.length;
	return buildPrismFaces([ring[k], ring[j], miter(ring, j), miter(ring, k)], z, z + parapetHeightM);
}

// Exact arithmetic: the shoelace sum; positive for a counter-clockwise outline.
function signedArea(outline: readonly Vec2[]) {
	return outline.reduce((sum, [x0, y0], i) => {
		const [x1, y1] = outline[(i + 1) % outline.length];
		return sum + x0 * y1 - x1 * y0;
	}, 0);
}
