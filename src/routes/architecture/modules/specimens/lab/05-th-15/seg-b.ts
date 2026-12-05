import type { Drawable } from '../../../../../../lib/scene/surface';
import { B, lineZ, roofLines, T, A, type Point2 } from './dims';
import { box, clipX, prismY, slopeSection, toDrawable, type Solid } from './mesh';
import { wallX } from './wall';

/** The gentle right slope with the courtyard cutout, and B's own sliver of left slope over its
 * footprint in the front and rear bands. */
function roof(): Solid[] {
	const right = slopeSection(roofLines.bRight, T);
	const left = slopeSection(roofLines.bLeft, T, B.x0);
	const { cut } = B;
	return [
		prismY(right, B.y0, cut.y0),
		prismY(clipX(right, cut.stripX0), cut.y0, cut.y1),
		prismY(right, cut.y1, B.y1),
		prismY(left, B.y0, cut.y0),
		prismY(left, cut.y1, B.y1)
	];
}

const leftEaveZ = lineZ(...roofLines.bLeft, B.x0);
const rearGable: Point2[] = [
	[B.x0, 0],
	[B.x1, 0],
	[B.x1, B.eaveZ],
	[B.ridgeX, B.ridgeZ],
	[B.x0, leftEaveZ]
];

/** Segment 2: the lower, wider gable with its front floor, windowed right wall, rear gable, the
 * left wall where it passes A's rear, and the roof with its courtyard cutout. */
export function buildSegB(): Drawable[] {
	return [
		toDrawable('th15-b-floor', [box(B.x0, B.x1, B.y0, B.floorY1, 0, T)]),
		toDrawable('th15-b-walls', [
			...wallX(B.x1 - T, B.x1, B.y0, B.y1, 0, B.eaveZ, B.windows),
			box(B.x0, B.x0 + T, A.y1, B.y1 - T, 0, leftEaveZ),
			prismY(rearGable, B.y1 - T, B.y1)
		]),
		toDrawable('th15-b-roof', roof())
	];
}
