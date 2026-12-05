import type { Drawable } from '../../../../../../lib/scene/surface';
import { box2, chainSolid, extrudeY, rect, type Chain } from './chain';
import { A, B, intersect, lineZ, roofLines, T, valley, type Point2 } from './dims';
import { innerLine, toDrawable } from './mesh';

/** Round 2 clean assembly: the courtyard reaches back to A's rear gable, the rear bridge beam
 * sits flush with the rear roof band, and the ridge cut leaves a band along the slope. */
export const HOUSE = {
	courtyard: { y0: B.cut.y0, y1: A.y1 },
	beamDepth: 0.7,
	/** Solid band of A's right slope below the ridge, along the slope. */
	ridgeBand: 0.9,
	/** Left skylight of A, along the slope from the ridge. */
	skylight: { d0: 0.7, y0: A.leftCut.y0, y1: A.leftCut.y1 }
} as const;

const len = ([ax, az]: Point2, [bx, bz]: Point2) => Math.hypot(bx - ax, bz - az);

/** Distance along a segment from `from` toward `to` at which the segment reaches x. */
const dAtX = (from: Point2, to: Point2, x: number) =>
	(len(from, to) * (x - from[0])) / (to[0] - from[0]);

const aEaveR: Point2 = [A.x1, A.eaveZ];
const aRidge: Point2 = [A.ridgeX, A.ridgeZ];
const aEaveL: Point2 = [A.x0, A.eaveZ];

/** Shell A as one closed ring: floor, right wall with the door, right slope with the ridge cut,
 * left slope with the skylight, left wall. */
function shellA(): Chain {
	const slope = len(aEaveR, aRidge);
	const { door, rightCut } = A;
	const { skylight } = HOUSE;
	const cutLow = dAtX(aEaveR, aRidge, valley[0]);
	return {
		outer: [[A.x0, 0], [A.x1, 0], aEaveR, aRidge, aEaveL],
		closed: true,
		thickness: T,
		panels: [
			[rect(0, A.x1 - A.x0, A.y0, A.y1)],
			[rect(0, A.eaveZ, A.y0, A.y1, [box2(door.z0, door.z1, door.y0, door.y1)])],
			[
				rect(0, slope, A.y0, A.y1, [
					box2(cutLow, slope - HOUSE.ridgeBand, rightCut.y0, rightCut.y1)
				])
			],
			[rect(0, slope, A.y0, A.y1, [box2(skylight.d0, slope / 2, skylight.y0, skylight.y1)])],
			[rect(0, A.eaveZ, A.y0, A.y1)]
		]
	};
}

/** A's inner ring section, closed by the rear gable. */
function gableA(): Point2[] {
	const left = innerLine(...roofLines.aLeft, T);
	const right = innerLine(...roofLines.aRight, T);
	const xi0 = A.x0 + T;
	const xi1 = A.x1 - T;
	return [
		[xi0, T],
		[xi1, T],
		[xi1, lineZ(...right, xi1)],
		intersect(...left, ...right),
		[xi0, lineZ(...left, xi0)]
	];
}

const bEave: Point2 = [B.x1, B.eaveZ];
const bRidge: Point2 = [B.ridgeX, B.ridgeZ];

/** Shell B as one open chain: floor from A's wall, right wall with both windows, the right slope
 * as one plane around the courtyard, and the left slope bridging onto A's right roof plane. */
function shellB(): Chain {
	const right = len(bEave, bRidge);
	const left = len(bRidge, valley);
	const strip = dAtX(bEave, bRidge, B.cut.stripX0);
	const sliver = dAtX(bRidge, valley, B.x0);
	const { courtyard: c, beamDepth } = HOUSE;
	const beamY1 = c.y1 + beamDepth;
	return {
		outer: [[B.x0, 0], [B.x1, 0], bEave, bRidge, valley],
		closed: false,
		thickness: T,
		start: [
			[B.x0, 0],
			[B.x0, 1]
		],
		end: roofLines.aRight,
		panels: [
			[rect(0, B.x1 - B.x0, B.y0, B.y1)],
			[
				rect(
					0,
					B.eaveZ,
					B.y0,
					B.y1,
					B.windows.map((w) => box2(w.z0, w.z1, w.y0, w.y1))
				)
			],
			[
				{
					contour: [
						[0, B.y0],
						[right, B.y0],
						[right, c.y0],
						[strip, c.y0],
						[strip, c.y1],
						[right, c.y1],
						[right, B.y1],
						[0, B.y1]
					]
				}
			],
			[
				rect(0, left, B.y0, c.y0),
				{
					contour: [
						[0, c.y1],
						[left, c.y1],
						[left, beamY1],
						[sliver, beamY1],
						[sliver, B.y1],
						[0, B.y1]
					]
				}
			]
		]
	};
}

/** B's rear gable inside its ring; its left edge stands at B's wall line under the roof sliver. */
function gableB(): Point2[] {
	const leftInner = innerLine(...roofLines.bLeft, T);
	const rightInner = innerLine(...roofLines.bRight, T);
	const xi1 = B.x1 - T;
	const sliverOuter: Point2 = [B.x0, lineZ(...roofLines.bLeft, B.x0)];
	const run = len(bRidge, valley);
	const inward: Point2 = [(bRidge[1] - valley[1]) / run, (valley[0] - bRidge[0]) / run];
	return [
		[B.x0, T],
		[xi1, T],
		[xi1, lineZ(...rightInner, xi1)],
		intersect(...leftInner, ...rightInner),
		[sliverOuter[0] + inward[0] * T, sliverOuter[1] + inward[1] * T],
		sliverOuter
	];
}

/** The triangular infill under B's front ridge that closes the wedge between A's right slope and
 * B's left slope, so the open clerestory reads beside it. */
function clerestoryInfill(): Point2[] {
	const inner = innerLine(...roofLines.bLeft, T);
	return [[A.x1, A.eaveZ], [A.x1, lineZ(...inner, A.x1)], intersect(...inner, ...roofLines.aRight)];
}

/** The whole house, each shell one welded mesh. */
export function buildHouse(): Drawable[] {
	return [
		toDrawable('th15-shell-a', [chainSolid(shellA()), extrudeY(gableA(), A.y1 - T, A.y1)]),
		toDrawable('th15-shell-b', [chainSolid(shellB()), extrudeY(gableB(), B.y1 - T, B.y1)]),
		toDrawable('th15-clerestory', [extrudeY(clerestoryInfill(), B.y0, B.y0 + T)])
	];
}
