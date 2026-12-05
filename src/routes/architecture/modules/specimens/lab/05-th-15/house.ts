import type { Drawable, Surface } from '../../../../../../lib/scene/surface';
import { box2, chainSolid, extrudeY, rect, type Chain, type Region } from './chain';
import {
	A,
	B,
	CONCRETE,
	CONCRETE_ZONES,
	intersect,
	lineZ,
	MATERIAL,
	roofLines,
	T,
	valley,
	type ConcreteZone,
	type Point2
} from './dims';
import { innerLine, toDrawable, toZonedDrawables, type FaceKind } from './mesh';

type V3 = readonly [number, number, number];

type Span = Readonly<{ y0: number; y1: number }>;

/** The plan of the welded house along Y with its openings. The XZ section is the shared one in
 * `dims`; only lengths, cuts and openings vary between rounds. */
export type HousePlan = Readonly<{
	/** Rear end of shell A. */
	aY1: number;
	/** Right-slope cut of A from the valley up to `ridgeBand` below the ridge. */
	rightCut: Span;
	ridgeBand: number;
	/** Left-slope skylight of A, along the slope from the ridge: `d0` to `d1Share` of the slope. */
	skylight: Span & Readonly<{ d0: number; d1Share: number }>;
	door: Span & Readonly<{ z0: number; z1: number }>;
	/** Courtyard cut in B's right slope; the roof keeps the eave strip x in [stripX0, B.x1]. */
	courtyard: Span & Readonly<{ stripX0: number }>;
	/** Rear bridge beam of B's left slope, landing on A's right roof plane. */
	beam: Span;
	/** Floor spans of B; between them the courtyard ground shows. */
	floors: readonly Span[];
	windows: readonly (Span & Readonly<{ z0: number; z1: number }>)[];
}>;

/** Round 2 clean assembly: the courtyard reaches back to A's rear gable, the rear bridge beam
 * sits flush with the rear roof band, and the ridge cut leaves a band along the slope. */
export const PLAN_R2: HousePlan = {
	aY1: A.y1,
	rightCut: { y0: A.rightCut.y0, y1: A.rightCut.y1 },
	ridgeBand: 0.9,
	skylight: { d0: 0.7, d1Share: 0.5, y0: A.leftCut.y0, y1: A.leftCut.y1 },
	door: A.door,
	courtyard: { y0: B.cut.y0, y1: A.y1, stripX0: B.cut.stripX0 },
	beam: { y0: A.y1, y1: A.y1 + 0.7 },
	floors: [{ y0: B.y0, y1: B.y1 }],
	windows: B.windows
};

/** Round 3 calibration against th-15: a shorter front band, a longer and wider courtyard, the
 * rear beam continuing the rear band's front edge onto A's roof and ending flush with A's rear
 * gable, the floor of B stopping at the covered bay. */
export const PLAN_R3: HousePlan = {
	aY1: 10,
	rightCut: { y0: 2.3, y1: 5.6 },
	ridgeBand: 0.85,
	skylight: { d0: 0.7, d1Share: 0.55, y0: 1.4, y1: 4.6 },
	door: { y0: 3.2, y1: 4.5, z0: T, z1: 2.35 },
	courtyard: { y0: 5.8, y1: 9.4, stripX0: 7 },
	beam: { y0: 9.4, y1: 10 },
	floors: [
		{ y0: B.y0, y1: 5.8 },
		{ y0: 10, y1: B.y1 }
	],
	windows: [
		{ y0: 3.4, y1: 5.1, z0: 0.55, z1: 1.85 },
		{ y0: 10.85, y1: 11.65, z0: 0.65, z1: 2 }
	]
};

const len = ([ax, az]: Point2, [bx, bz]: Point2) => Math.hypot(bx - ax, bz - az);

/** Distance along a segment from `from` toward `to` at which the segment reaches x. */
const dAtX = (from: Point2, to: Point2, x: number) =>
	(len(from, to) * (x - from[0])) / (to[0] - from[0]);

const aEaveR: Point2 = [A.x1, A.eaveZ];
const aRidge: Point2 = [A.ridgeX, A.ridgeZ];
const aEaveL: Point2 = [A.x0, A.eaveZ];

/** Shell A as one closed ring: floor, right wall with the door, right slope with the ridge cut,
 * left slope with the skylight, left wall. */
function shellA(plan: HousePlan): Chain {
	const slope = len(aEaveR, aRidge);
	const { door, rightCut, skylight, aY1 } = plan;
	const cutLow = dAtX(aEaveR, aRidge, valley[0]);
	return {
		outer: [[A.x0, 0], [A.x1, 0], aEaveR, aRidge, aEaveL],
		closed: true,
		thickness: T,
		panels: [
			[rect(0, A.x1 - A.x0, A.y0, aY1)],
			[rect(0, A.eaveZ, A.y0, aY1, [box2(door.z0, door.z1, door.y0, door.y1)])],
			[rect(0, slope, A.y0, aY1, [box2(cutLow, slope - plan.ridgeBand, rightCut.y0, rightCut.y1)])],
			[
				rect(0, slope, A.y0, aY1, [
					box2(skylight.d0, slope * skylight.d1Share, skylight.y0, skylight.y1)
				])
			],
			[rect(0, A.eaveZ, A.y0, aY1)]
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

/** B's floor: its spans, plus the strip under the right wall between them, so the wall stays
 * whole down to the ground along the courtyard. */
function floorB(plan: HousePlan): Region[] {
	const width = B.x1 - B.x0;
	const spans = plan.floors.map((f) => rect(0, width, f.y0, f.y1));
	const gaps = plan.floors.slice(1).map((f, i) => rect(width - T, width, plan.floors[i].y1, f.y0));
	return [...spans, ...gaps];
}

/** Shell B as one open chain: floor from A's wall, right wall with both windows, the right slope
 * as one plane around the courtyard, and the left slope bridging onto A's right roof plane. */
function shellB(plan: HousePlan): Chain {
	const right = len(bEave, bRidge);
	const left = len(bRidge, valley);
	const { courtyard: c, beam } = plan;
	const strip = dAtX(bEave, bRidge, c.stripX0);
	const sliver = dAtX(bRidge, valley, B.x0);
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
			floorB(plan),
			[
				rect(
					0,
					B.eaveZ,
					B.y0,
					B.y1,
					plan.windows.map((w) => box2(w.z0, w.z1, w.y0, w.y1))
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
						[0, beam.y0],
						[left, beam.y0],
						[left, beam.y1],
						[sliver, beam.y1],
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

/** The solids of the whole house, grouped by part. */
function houseSolids(plan: HousePlan) {
	return {
		a: [chainSolid(shellA(plan)), extrudeY(gableA(), plan.aY1 - T, plan.aY1)],
		b: [chainSolid(shellB(plan)), extrudeY(gableB(), B.y1 - T, B.y1)],
		clerestory: [extrudeY(clerestoryInfill(), B.y0, B.y0 + T)]
	};
}

function buildPlain(plan: HousePlan, surface: Surface): Drawable[] {
	const { a, b, clerestory } = houseSolids(plan);
	return [
		{ ...toDrawable('th15-shell-a', a), ...surface },
		{ ...toDrawable('th15-shell-b', b), ...surface },
		{ ...toDrawable('th15-clerestory', clerestory), ...surface }
	];
}

/** Round 2 clean assembly: each shell one welded mesh. */
export function buildHouse(): Drawable[] {
	return buildPlain(PLAN_R2, MATERIAL);
}

/** Round 3 calibration: the Round 3 plan in one matte light concrete with standard outlines. */
export function buildHouseR3(): Drawable[] {
	return buildPlain(PLAN_R3, CONCRETE);
}

/** Share of a unit normal's z beyond which a face counts as a floor or a ceiling. */
const LEVEL_FACE = 0.5;

const outerOr = (kind: FaceKind, otherwise: ConcreteZone): ConcreteZone =>
	kind === 'outer' || kind === 'front' ? 'outer' : otherwise;

/** A's ring: outer skin and front section bright; inside, the floor in reveal and every other
 * face deep; the door passage deep; the cut thickness of the roof openings in reveal. */
const zoneRingA = (kind: FaceKind, [, , nz]: V3, [x, , z]: V3): ConcreteZone => {
	if (kind === 'inner') return nz > LEVEL_FACE ? 'reveal' : 'cavity';
	const doorPassage = kind === 'side' && x > A.x1 - T - 1e-6 && z < A.eaveZ;
	return doorPassage ? 'cavity' : outerOr(kind, 'reveal');
};

/** B's ring: outer skin and front section bright; the porch ceilings deep; inner walls, the
 * floor and every reveal in the medium tone. */
const zoneRingB = (kind: FaceKind, [, , nz]: V3): ConcreteZone =>
	kind === 'inner' && nz < -LEVEL_FACE ? 'cavity' : outerOr(kind, 'reveal');

/** The rear gables stand inside the rings: A's deep at the end of the hollow, B's lit through
 * the courtyard. */
const zoneGableA = (): ConcreteZone => 'cavity';
const zoneGableB = (): ConcreteZone => 'reveal';

/** The infill's front face is part of B's front section; the rest is the pocket under B's
 * left overhang. */
const zoneInfill = (kind: FaceKind): ConcreteZone => (kind === 'front' ? 'outer' : 'cavity');

/** Round 3 surface: the calibrated plan in three concrete tones by exposure, without outlines. */
export function buildHouseSurface(): Drawable[] {
	const { a, b, clerestory } = houseSolids(PLAN_R3);
	return [
		...toZonedDrawables(
			'th15-shell-a',
			[
				{ solid: a[0], zone: zoneRingA },
				{ solid: a[1], zone: zoneGableA }
			],
			CONCRETE_ZONES
		),
		...toZonedDrawables(
			'th15-shell-b',
			[
				{ solid: b[0], zone: zoneRingB },
				{ solid: b[1], zone: zoneGableB }
			],
			CONCRETE_ZONES
		),
		...toZonedDrawables(
			'th15-clerestory',
			[{ solid: clerestory[0], zone: zoneInfill }],
			CONCRETE_ZONES
		)
	];
}
