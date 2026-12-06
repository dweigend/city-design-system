import type { Vec2 } from '../../core/geometry';
import { ringIndex, type Ring } from './profile';

export type Frame = { origin: Vec2; xAxis: Vec2; handedness: number };

const identityAngle: Vec2 = /* Exact arithmetic: cosine and sine of zero. */ [1, 0];
const direct = /* Exact arithmetic: preserve a positive orientation. */ 1;

function canonicalStart(points: readonly Vec2[]): number {
	let best = 0;
	for (let i = 1; i < points.length; i++) {
		const [x, y] = points[i];
		const [bx, by] = points[best];
		if (x < bx || (x === bx && y < by)) best = i;
	}
	return best;
}

function centroid(points: readonly Vec2[], start: number): Vec2 {
	let x = 0;
	let y = 0;
	for (let step = 0; step < points.length; step++) {
		const [px, py] = points[(start + step) % points.length];
		x += px;
		y += py;
	}
	return [x / points.length, y / points.length];
}

export function rigidFrames(
	a: Ring,
	b: Ring,
	alignment: { shift: number; direction: number },
	handedness: number
) {
	const size = a.points.length;
	const startA = canonicalStart(a.points);
	const aCenter = centroid(a.points, startA);
	const bCenter = centroid(b.points, canonicalStart(b.points));
	let cosSum = 0;
	let sinSum = 0;
	for (let step = 0; step < size; step++) {
		const i = (startA + step) % size;
		const j = ringIndex(alignment.shift + alignment.direction * i, size);
		const ax = a.points[i][0] - aCenter[0];
		const ay = handedness * (a.points[i][1] - aCenter[1]);
		const bx = b.points[j][0] - bCenter[0];
		const by = b.points[j][1] - bCenter[1];
		cosSum += ax * bx + ay * by;
		sinSum += ax * by - ay * bx;
	}
	const norm = Math.hypot(cosSum, sinSum);
	const bAxis: Vec2 = norm ? [cosSum / norm, sinSum / norm] : identityAngle;
	return {
		representative: { origin: aCenter, xAxis: identityAngle, handedness },
		member: { origin: bCenter, xAxis: bAxis, handedness: direct },
		bAxis
	};
}
