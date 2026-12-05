import type { Drawable } from '../../../../../../lib/scene/surface';
import { B, intersect, JOINT, lineZ, roofLines, T, valley, type Point2 } from './dims';
import { box, clipX, innerLine, prismY, slopeSection, toDrawable } from './mesh';

/** B's left slope from its own wall line out to A's right roof plane, its end face mitered into
 * that plane. */
function overhang(): Point2[] {
	const inner = innerLine(...roofLines.bLeft, T);
	return [
		valley,
		[B.x0, lineZ(...roofLines.bLeft, B.x0)],
		[B.x0, lineZ(...inner, B.x0)],
		intersect(...inner, ...roofLines.aRight)
	];
}

/** Segment 3: the valley joint. The front bridge carries B's left slope onto A's roof plane;
 * the rear beam spans from A's rear strip across the courtyard to B's eave strip; a pier and a
 * sill frame the triangular clerestory at the front. */
export function buildSegC(): Drawable[] {
	const { front, rear, pier, sill } = JOINT;
	const left = slopeSection(roofLines.bLeft, T, B.x0);
	const right = clipX(slopeSection(roofLines.bRight, T), -Infinity, B.cut.stripX0);
	return [
		toDrawable('th15-c-front-bridge', [prismY(overhang(), front.y0, front.y1)]),
		toDrawable('th15-c-rear-beam', [
			prismY(overhang(), rear.y0, rear.y1),
			prismY(left, rear.y0, rear.y1),
			prismY(right, rear.y0, rear.y1)
		]),
		toDrawable('th15-c-clerestory', [
			box(pier.x0, pier.x1, pier.y0, pier.y1, pier.z0, pier.z1),
			box(valley[0], pier.x1, sill.y0, sill.y1, sill.z0, sill.z1)
		])
	];
}
