import type { Drawable } from '../../../../../../lib/scene/surface';
import { A, roofLines, T, xBelowRidge, type Point2 } from './dims';
import { box, clipX, prismY, slopeSection, toDrawable, type Solid } from './mesh';
import { wallX } from './wall';

/** The steep slope sections, split along Y where the cutouts remove part of the slab. */
function roof(): Solid[] {
	const left = slopeSection(roofLines.aLeft, T);
	const right = slopeSection(roofLines.aRight, T);
	const skyHi = xBelowRidge(roofLines.aLeft, A.leftCut.ridgeKeep);
	const skyLo = xBelowRidge(roofLines.aLeft, (A.ridgeZ - A.eaveZ) / 2);
	const cutX = xBelowRidge(roofLines.aRight, A.rightCut.ridgeKeep);
	const { leftCut: l, rightCut: r } = A;
	return [
		prismY(left, A.y0, l.y0),
		prismY(clipX(left, -Infinity, skyLo), l.y0, l.y1),
		prismY(clipX(left, skyHi), l.y0, l.y1),
		prismY(left, l.y1, A.y1),
		prismY(right, A.y0, r.y0),
		prismY(clipX(right, -Infinity, cutX), r.y0, r.y1),
		prismY(right, r.y1, A.y1)
	];
}

const rearGable: Point2[] = [
	[A.x0, 0],
	[A.x1, 0],
	[A.x1, A.eaveZ],
	[A.ridgeX, A.ridgeZ],
	[A.x0, A.eaveZ]
];

/** Segment 1: the tall steep gable, open at the front, closed at the rear, with its door and
 * its two roof cutouts. */
export function buildSegA(): Drawable[] {
	return [
		toDrawable('th15-a-floor', [box(A.x0, A.x1, A.y0, A.y1, 0, T)]),
		toDrawable('th15-a-walls', [
			box(A.x0, A.x0 + T, A.y0, A.y1, 0, A.eaveZ),
			...wallX(A.x1 - T, A.x1, A.y0, A.y1, 0, A.eaveZ, [A.door]),
			prismY(rearGable, A.y1 - T, A.y1)
		]),
		toDrawable('th15-a-roof', roof())
	];
}
