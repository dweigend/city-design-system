import type { Surface } from '../../../../../../lib/scene/surface';

/** Lab run 05, th-15: shared fixed dimensions, roof-plane math, camera and material.
 * Z-up meters. +X runs left to right across the twin gables, +Y front to back along the
 * ridges, z = 0 is ground. Profiles are drawn in the XZ section and extruded along Y. */

export type Point2 = readonly [number, number];

/** Uniform shell thickness of walls, slabs and roofs. */
export const T = 0.35;

/** Shell A: the tall steep gable on the left. */
export const A = {
	x0: 0,
	x1: 4.2,
	y0: 0,
	y1: 9.8,
	ridgeX: 2.1,
	eaveZ: 2.7,
	ridgeZ: 6.2,
	/** Right-slope cutout along Y; the slope keeps only its top `ridgeKeep` meters. */
	rightCut: { y0: 2.6, y1: 5.8, ridgeKeep: 0.6 },
	/** Left-slope skylight along Y, in the upper half of the slope. */
	leftCut: { y0: 1.6, y1: 4.8, ridgeKeep: 0.6 },
	door: { y0: 3.2, y1: 4.6, z0: T, z1: 2.35 }
} as const;

/** Shell B: the lower, wider gable on the right with the courtyard roof cutout. */
export const B = {
	x0: 4.2,
	x1: 8.8,
	y0: 2.6,
	y1: 12.6,
	ridgeX: 4.6,
	eaveZ: 2.5,
	ridgeZ: 4.55,
	floorY1: 6.4,
	/** Courtyard cutout: the roof keeps only the eave strip x in [stripX0, x1]. */
	cut: { y0: 6.4, y1: 10.2, stripX0: 6.8 },
	windows: [
		{ y0: 3.6, y1: 5.2, z0: 0.6, z1: 1.9 },
		{ y0: 10.8, y1: 11.7, z0: 0.6, z1: 2.0 }
	]
} as const;

/** Segment 3: the valley bridges and the front clerestory pier. */
export const JOINT = {
	front: { y0: B.y0, y1: B.cut.y0 },
	/** Rear beam: lands on A's rear gable strip and reaches the start of B's rear band. */
	rear: { y0: A.y1 - T, y1: B.cut.y1 },
	pier: { x0: B.x0, x1: B.x0 + T, y0: B.y0, y1: B.y0 + T, z0: A.eaveZ, z1: 4.35 },
	sill: { y0: B.y0, y1: B.y0 + T, z0: A.eaveZ - T, z1: A.eaveZ }
} as const;

/** The z of a straight line through two section points, at x. */
export function lineZ([ax, az]: Point2, [bx, bz]: Point2, x: number): number {
	return az + ((bz - az) * (x - ax)) / (bx - ax);
}

/** Offsets a line through two points by `d` along its left-hand normal. */
export function offsetLine(a: Point2, b: Point2, d: number): [Point2, Point2] {
	const dx = b[0] - a[0];
	const dz = b[1] - a[1];
	const len = Math.hypot(dx, dz);
	const nx = -dz / len;
	const nz = dx / len;
	return [
		[a[0] + nx * d, a[1] + nz * d],
		[b[0] + nx * d, b[1] + nz * d]
	];
}

/** Intersection of two infinite section lines. */
export function intersect(a: Point2, b: Point2, c: Point2, d: Point2): Point2 {
	const r: Point2 = [b[0] - a[0], b[1] - a[1]];
	const s: Point2 = [d[0] - c[0], d[1] - c[1]];
	const den = r[0] * s[1] - r[1] * s[0];
	const u = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
	return [a[0] + r[0] * u, a[1] + r[1] * u];
}

/** Outer roof lines in section, eave point first, ridge point second. */
export const roofLines = {
	aLeft: [
		[A.x0, A.eaveZ],
		[A.ridgeX, A.ridgeZ]
	],
	aRight: [
		[A.x1, A.eaveZ],
		[A.ridgeX, A.ridgeZ]
	],
	bRight: [
		[B.x1, B.eaveZ],
		[B.ridgeX, B.ridgeZ]
	],
	/** B's left slope at the same pitch as its right slope, reaching left toward A. */
	bLeft: [
		[B.ridgeX - (B.x1 - B.ridgeX), B.eaveZ],
		[B.ridgeX, B.ridgeZ]
	]
} as const satisfies Record<string, readonly [Point2, Point2]>;

/** The valley point where B's left outer slope meets A's right outer slope (x ≈ 3.43, z ≈ 3.98). */
export const valley: Point2 = intersect(...roofLines.bLeft, ...roofLines.aRight);

/** The x on a slope line where it lies `drop` meters below its ridge. */
export function xBelowRidge([eave, ridge]: readonly [Point2, Point2], drop: number): number {
	const z = ridge[1] - drop;
	return ridge[0] + ((eave[0] - ridge[0]) * (ridge[1] - z)) / (ridge[1] - eave[1]);
}

/** Bearing and elevation solved from the reference axes: +X falls ~23°, +Y rises ~28° on screen. */
export const CAMERA = {
	bearingRad: (42 * Math.PI) / 180,
	elevationRad: (28 * Math.PI) / 180,
	fill: 0.86,
	zoom: 1,
	marginM: 0.6
} as const;

/** Calm, light, monochrome model concrete. */
export const MATERIAL: Surface = { color: '--model-white', finish: 'matte' };

/** Fine even concrete grain of the Round 3 shells (MAT-8). */
const CONCRETE_GRAIN = { amount: 0.018, cellM: 0.03 } as const;

/** Round 3 calibration: calm matte light concrete with the stage's standard outlines. */
export const CONCRETE: Surface = {
	color: '--lab-concrete',
	finish: 'matte',
	grain: CONCRETE_GRAIN
};

/** Round 3 surface: three concrete tones by exposure, no ink outlines, so the forms read through
 * light and shadow alone. */
const quiet = (color: `--${string}`): Surface => ({
	color,
	finish: 'matte',
	grain: CONCRETE_GRAIN,
	stroke: { color, width: 1, opacity: 0 }
});

export const CONCRETE_ZONES = {
	/** Sunlit outer roofs, outer walls and front section faces. */
	outer: quiet('--lab-concrete'),
	/** Reveals, soffits, cut thickness, porch walls and floors. */
	reveal: quiet('--lab-concrete-reveal'),
	/** The deep hollow of A, its ceilings, the door passage and the pocket under B's overhang. */
	cavity: quiet('--lab-concrete-cavity')
} as const satisfies Record<string, Surface>;

export type ConcreteZone = keyof typeof CONCRETE_ZONES;
