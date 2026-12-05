import type { Bounds3 } from '../../../../../../../lib/core/geometry';
import { readModelSurface, type Drawable, type Surface } from '../../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../../specimen';

/* Lab round 3 for th-15: a tall steep gable dominating a low broad one stepped back beside it.
 * The low ridge sits outside the tall body, so its short inner slope meets the steep slope in a
 * real valley. Profiles live in the (y, z) plane and extrude along +x; the open gable
 * ends face -x and the long windowed wall faces -y.
 *
 * Seam-free builder: every shell is a conforming grid. All segments share one x grid and every
 * segment keeps its own s grid, so two coplanar cells always share both vertices of their common
 * edge and the crease pass sees a 0° fold there. Faces are emitted only between a solid cell and
 * an empty one (a hole, an open end or an inactive neighbour segment), so no buried duplicate
 * faces stand inside the walls. */

type P2 = readonly [number, number];
type P3 = readonly [number, number, number];
type Range = readonly [number, number];
type Hole = Readonly<{ x: Range; s: Range }>;

const eps = 1e-6;

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P3, b: P3): P3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const mean = (points: readonly P3[]): P3 => {
	const sum = points.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]] as P3, [0, 0, 0]);
	return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length];
};
/** Exact at both ends, so corner vertices weld bit for bit across segments. */
const lerp = (a: P2, b: P2, t: number): P2 =>
	t <= 0 ? a : t >= 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unique = (values: readonly number[]) =>
	[...values]
		.sort((a, b) => a - b)
		.filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-5);

class MeshBuilder {
	readonly positions: number[] = [];
	readonly indices: number[] = [];

	/** One planar convex face, wound to face away from `center`; zero-area triangles are dropped. */
	face(points: readonly P3[], center: P3) {
		const n = points.reduce(
			(acc, p, i) => {
				const q = points[(i + 1) % points.length];
				return [
					acc[0] + (p[1] - q[1]) * (p[2] + q[2]),
					acc[1] + (p[2] - q[2]) * (p[0] + q[0]),
					acc[2] + (p[0] - q[0]) * (p[1] + q[1])
				] as P3;
			},
			[0, 0, 0] as P3
		);
		if (Math.hypot(...n) < 1e-9) return;
		const ordered = dot(n, sub(mean(points), center)) < 0 ? [...points].reverse() : points;
		const base = this.positions.length / 3;
		for (const p of ordered) this.positions.push(p[0], p[1], p[2]);
		for (let i = 1; i < ordered.length - 1; i++) {
			const area = cross(sub(ordered[i], ordered[0]), sub(ordered[i + 1], ordered[0]));
			if (Math.hypot(...area) > 1e-9) this.indices.push(base, base + i, base + i + 1);
		}
	}
}

/** Offsets a polyline by `t` to its left, the interior side; closed rings miter every corner. */
function inset(points: readonly P2[], t: number, closed: boolean): P2[] {
	const n = points.length;
	const normal = (i: number): P2 => {
		const a = points[i];
		const b = points[(i + 1) % n];
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
	};
	return points.map((p, i) => {
		const hasPrev = closed || i > 0;
		const hasNext = closed || i < n - 1;
		if (!hasPrev) return [p[0] + normal(i)[0] * t, p[1] + normal(i)[1] * t];
		if (!hasNext) {
			const m = normal((i - 1 + n) % n);
			return [p[0] + m[0] * t, p[1] + m[1] * t];
		}
		const a = normal((i - 1 + n) % n);
		const b = normal(i);
		const k = t / (1 + a[0] * b[0] + a[1] * b[1]);
		return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
	});
}

/** A thick ring of an outer profile and its inset, extruded along x. Segment i runs from point i
 * to point i + 1; hole `s` runs along it from 0 to 1. */
type Shell = Readonly<{
	outer: readonly P2[];
	thickness: number;
	closed: boolean;
	x: Range;
	/** Per-segment x ranges; absent segments use `x`. */
	segmentX?: Readonly<Record<number, Range>>;
	holes?: Readonly<Record<number, readonly Hole[]>>;
	skip?: readonly number[];
	/** Close the +x end with one monolithic gable wall of the full profile. */
	capEnd?: boolean;
}>;

function addShell(mesh: MeshBuilder, shell: Shell) {
	const { outer, closed, thickness: t, x } = shell;
	const inner = inset(outer, t, closed);
	const count = closed ? outer.length : outer.length - 1;
	const active = (i: number) => i >= 0 && i < count && !shell.skip?.includes(i);
	const segX = (i: number) => shell.segmentX?.[i] ?? x;
	const holes = (i: number) => shell.holes?.[i] ?? [];
	const capFrom = x[1] - t;

	const xs = unique([
		x[0],
		x[1],
		...(shell.capEnd ? [capFrom] : []),
		...Array.from({ length: count }, (_, i) => [...segX(i), ...holes(i).flatMap((h) => h.x)]).flat()
	]).filter((v) => v >= x[0] - eps && v <= x[1] + eps);
	const ss = Array.from({ length: count }, (_, i) =>
		unique([0, 1, ...holes(i).flatMap((h) => h.s)]).filter((v) => v >= -eps && v <= 1 + eps)
	);

	const solid = (i: number, k: number, m: number): boolean => {
		if (!active(i) || k < 0 || k >= xs.length - 1) return false;
		const xm = (xs[k] + xs[k + 1]) / 2;
		const [a, b] = segX(i);
		if (xm < a || xm > b) return false;
		const sm = (ss[i][m] + ss[i][m + 1]) / 2;
		return !holes(i).some((h) => xm > h.x[0] && xm < h.x[1] && sm > h.s[0] && sm < h.s[1]);
	};
	const next = (i: number) => (closed ? (i + 1) % count : i + 1);
	const prev = (i: number) => (closed ? (i - 1 + count) % count : i - 1);
	const o = (i: number, s: number, xv: number): P3 => {
		const p = lerp(outer[i], outer[(i + 1) % outer.length], s);
		return [xv, p[0], p[1]];
	};
	const n = (i: number, s: number, xv: number): P3 => {
		const p = lerp(inner[i], inner[(i + 1) % inner.length], s);
		return [xv, p[0], p[1]];
	};

	for (let i = 0; i < count; i++) {
		const sg = ss[i];
		for (let k = 0; k < xs.length - 1; k++) {
			const [xa, xb] = [xs[k], xs[k + 1]];
			for (let m = 0; m < sg.length - 1; m++) {
				if (!solid(i, k, m)) continue;
				const [sa, sb] = [sg[m], sg[m + 1]];
				const center = mean([o(i, sa, xa), o(i, sb, xb), n(i, sa, xa), n(i, sb, xb)]);
				mesh.face([o(i, sa, xa), o(i, sb, xa), o(i, sb, xb), o(i, sa, xb)], center);
				if (!(shell.capEnd && xa >= capFrom - eps))
					mesh.face([n(i, sa, xa), n(i, sb, xa), n(i, sb, xb), n(i, sa, xb)], center);
				// End faces across x.
				const xFace = (xv: number) =>
					mesh.face([o(i, sa, xv), o(i, sb, xv), n(i, sb, xv), n(i, sa, xv)], center);
				if (!solid(i, k - 1, m)) xFace(xa);
				if (!solid(i, k + 1, m) && !(shell.capEnd && xb >= x[1] - eps)) xFace(xb);
				// Reveal faces across s, also at a corner whose neighbour segment is empty.
				const sFace = (sv: number) =>
					mesh.face([o(i, sv, xa), o(i, sv, xb), n(i, sv, xb), n(i, sv, xa)], center);
				const before =
					m > 0 ? solid(i, k, m - 1) : active(prev(i)) && solid(prev(i), k, ss[prev(i)].length - 2);
				const after = m < sg.length - 2 ? solid(i, k, m + 1) : active(next(i)) && solid(next(i), k, 0);
				if (!before) sFace(sa);
				if (!after) sFace(sb);
			}
		}
	}

	if (shell.capEnd) {
		const ring = (pts: readonly P2[], xv: number): P3[] => pts.map(([y, z]) => [xv, y, z]);
		const mid = mean(ring(outer, x[1]));
		mesh.face(ring(outer, x[1]), [x[1] - 1, mid[1], mid[2]]);
		mesh.face(ring(inner, capFrom), [x[1], mid[1], mid[2]]);
	}
	return inner;
}

function readBounds(positions: readonly number[]): Bounds3 {
	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < positions.length; i += 3)
		for (let a = 0; a < 3; a++) {
			min[a] = Math.min(min[a], positions[i + a]);
			max[a] = Math.max(max[a], positions[i + a]);
		}
	return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
}

type Finish = Readonly<{
	surface: Surface;
	creaseAngleRad: number;
	faces?: Readonly<{ top: number; lit: number; shadow: number }>;
}>;

/** Separate drawables per part, or one monolithic drawable when `parts` has a single entry. */
function build(id: string, finish: Finish, parts: Readonly<Record<string, (mesh: MeshBuilder) => void>>) {
	return () => {
		const drawables: Drawable[] = [];
		const all: number[] = [];
		for (const [name, draw] of Object.entries(parts)) {
			const mesh = new MeshBuilder();
			draw(mesh);
			all.push(...mesh.positions);
			drawables.push({
				...finish.surface,
				id: `${id}/${name}`,
				creaseAngleRad: finish.creaseAngleRad,
				...(finish.faces ? { faces: finish.faces } : {}),
				shape: { kind: 'mesh', positions: mesh.positions, indices: mesh.indices }
			});
		}
		return { drawables, focus: readBounds(all) };
	};
}

/* ---------- one parametric twin-gable house ---------- */

const deg = Math.PI / 180;

type HouseSpec = Readonly<{
	t: number;
	tall: Readonly<{ width: number; eave: number; pitchDeg: number; x: Range }>;
	/** Low gable: ridge as a share of the tall ridge, ridge line `peakY` outside the tall body (< 0). */
	low: Readonly<{ ridgeRatio: number; eave: number; pitchDeg: number; peakY: number; x: Range }>;
	/** Skylight in the steep -y slope: x range and its s span from the ridge (0); the lower edge
	 * stops `valleyBand` metres above the valley. */
	tallCut: Readonly<{ x: Range; s0: number; valleyBand: number }>;
	/** Rear void of the low roof: x range, depth down the outer slope, inner strip kept at the valley. */
	lowCut: Readonly<{ x: Range; outerDepth: number; innerKeep: number }>;
	/** Doorway in the dividing wall, from the floor slab up to `top`. */
	door: Readonly<{ x: Range; top: number }>;
	windows: readonly Readonly<{ x: Range; z: Range }>[];
	/** Open the low rear gable into a portal frame of this depth: the lightwell topology. */
	openRear?: number;
}>;

type House = HouseSpec &
	Readonly<{ tallRidge: number; lowRidge: number; right: number; valley: P2; peak: P2 }>;

function resolve(spec: HouseSpec): House {
	const { tall, low } = spec;
	const half = tall.width / 2;
	const tallSlope = Math.tan(tall.pitchDeg * deg);
	const tallRidge = tall.eave + tallSlope * half;
	const lowRidge = low.ridgeRatio * tallRidge;
	const lowSlope = Math.tan(low.pitchDeg * deg);
	const right = low.peakY - (lowRidge - low.eave) / lowSlope;
	// Valley: the low inner slope z = lowRidge - lowSlope (y - peakY) meets z = eave + tallSlope y.
	const vy = (lowRidge + lowSlope * low.peakY - tall.eave) / (tallSlope + lowSlope);
	return {
		...spec,
		tallRidge,
		lowRidge,
		right,
		valley: [vy, tall.eave + tallSlope * vy],
		peak: [low.peakY, lowRidge]
	};
}

/** Wall hole s range for a vertical segment running from `top` down to `bottom`. */
const down = (top: number, bottom: number, [z0, z1]: Range): Range => [
	(top - z1) / (top - bottom),
	(top - z0) / (top - bottom)
];

function tallShell(h: House): Shell {
	const { width, eave, x } = h.tall;
	const half = width / 2;
	const slopeLen = Math.hypot(half, h.tallRidge - eave);
	const sValley = (half - h.valley[0]) / half;
	const cutS1 = Math.max(h.tallCut.s0 + 0.1, sValley - h.tallCut.valleyBand / slopeLen);
	return {
		// The dividing wall has a vertex at floor-slab height, so the doorway ends flush on the slab.
		outer: [
			[0, 0],
			[width, 0],
			[width, eave],
			[half, h.tallRidge],
			[0, eave],
			[0, h.t]
		],
		thickness: h.t,
		closed: true,
		x,
		capEnd: true,
		holes: {
			3: [
				{ x: h.tallCut.x, s: [h.tallCut.s0, cutS1] },
				// Below the valley the steep slope would stand buried in the low vault: the dividing
				// wall ends in a horizontal beam with a triangular void above it.
				{ x: [h.low.x[0], x[1] - h.t], s: [sValley, 1] }
			],
			4: [{ x: h.door.x, s: [(eave - h.door.top) / (eave - h.t), 1] }]
		}
	};
}

function lowShell(h: House): Shell {
	const { eave, x } = h.low;
	const v = h.valley;
	const right = h.right;
	const tallEnd = h.tall.x[1];
	const cut = h.lowCut;
	const floorS0 = (0 - right) / (v[0] - right);
	const innerLen = Math.hypot(h.peak[0] - v[0], h.peak[1] - v[1]);
	const open = h.openRear;
	const cutX: Range = open ? [cut.x[0], x[1] - open] : cut.x;
	return {
		// valley → ridge → eave → base → floor at the valley line → back up to the valley.
		outer: [v, h.peak, [right, eave], [right, 0], [v[0], 0]],
		thickness: h.t,
		closed: true,
		x,
		capEnd: !open,
		// The +y wall closes the low body only behind the steep one, rising out of its back wall.
		segmentX: { 4: [tallEnd - h.t, x[1]] },
		holes: {
			0: [{ x: cutX, s: [Math.min(0.95, cut.innerKeep / innerLen), 1] }],
			1: [{ x: cutX, s: [0, cut.outerDepth] }],
			2: h.windows.map((w) => ({ x: w.x, s: down(eave, 0, w.z) })),
			// Beside the steep body the low floor stops at the steep wall.
			3: [{ x: [x[0], tallEnd - h.t], s: [floorS0, 1] }]
		}
	};
}

function monolith(spec: HouseSpec) {
	const h = resolve(spec);
	return {
		monolith: (mesh: MeshBuilder) => {
			addShell(mesh, tallShell(h));
			addShell(mesh, lowShell(h));
		}
	};
}

/* ---------- r3-a: refined r2-d, hero silhouette and ridge contrast ---------- */

const houseA: HouseSpec = {
	t: 0.44,
	tall: { width: 5.4, eave: 3.0, pitchDeg: 61, x: [0, 9.6] },
	low: { ridgeRatio: 0.62, eave: 2.45, pitchDeg: 35, peakY: -1.25, x: [2.8, 13.8] },
	tallCut: { x: [2.5, 5.6], s0: 0.17, valleyBand: 0.45 },
	lowCut: { x: [8.3, 13.05], outerDepth: 0.5, innerKeep: 0.4 },
	door: { x: [3.75, 4.85], top: 2.3 },
	windows: [
		{ x: [4.1, 5.8], z: [0.8, 2.0] },
		{ x: [11.6, 12.25], z: [0.7, 2.05] }
	]
};

/* ---------- r3-b: refined r2-b, deep stagger and broad low wing ---------- */

const houseB: HouseSpec = {
	t: 0.38,
	tall: { width: 5.2, eave: 2.9, pitchDeg: 62, x: [0, 10.2] },
	low: { ridgeRatio: 0.6, eave: 2.4, pitchDeg: 33, peakY: -1.55, x: [3.6, 15.4] },
	tallCut: { x: [3.2, 6.4], s0: 0.16, valleyBand: 0.4 },
	lowCut: { x: [9.0, 14.75], outerDepth: 0.5, innerKeep: 0.42 },
	door: { x: [4.5, 5.6], top: 2.25 },
	windows: [
		{ x: [4.9, 6.7], z: [0.75, 1.98] },
		{ x: [13.2, 13.85], z: [0.68, 2.0] }
	]
};

/* ---------- r3-c: crossover, chunky cast slabs and tight framing ---------- */

const houseC: HouseSpec = {
	t: 0.46,
	tall: { width: 5.2, eave: 3.0, pitchDeg: 61, x: [0, 10.0] },
	low: { ridgeRatio: 0.58, eave: 2.4, pitchDeg: 34, peakY: -1.4, x: [3.4, 14.8] },
	tallCut: { x: [3.0, 6.2], s0: 0.17, valleyBand: 0.45 },
	lowCut: { x: [8.8, 14.05], outerDepth: 0.52, innerKeep: 0.42 },
	door: { x: [4.3, 5.4], top: 2.3 },
	windows: [
		{ x: [4.7, 6.5], z: [0.72, 2.0] },
		{ x: [12.6, 13.25], z: [0.68, 2.0] }
	]
};

/* ---------- r3-d: open-sky lightwell, the low rear gable becomes a portal frame ---------- */

const houseD: HouseSpec = {
	t: 0.46,
	tall: { width: 5.3, eave: 3.0, pitchDeg: 61, x: [0, 9.8] },
	low: { ridgeRatio: 0.6, eave: 2.45, pitchDeg: 35, peakY: -1.3, x: [3.0, 14.2] },
	tallCut: { x: [2.7, 5.8], s0: 0.17, valleyBand: 0.45 },
	lowCut: { x: [8.4, 14.2], outerDepth: 0.62, innerKeep: 0.0 },
	door: { x: [3.95, 5.05], top: 2.3 },
	windows: [{ x: [4.3, 6.0], z: [0.8, 2.0] }],
	openRear: 0.55
};

/* ---------- finish and camera ---------- */

const board = readModelSurface({ family: 'board', tone: 'white' }, 'normal', false);

/** Calm cast plaster: faint hairlines only, brighter roofs and a softer shaded wall. */
const plaster: Finish = {
	surface: { ...board, stroke: { color: '--model-ink', width: 0.8, opacity: 0.28, hidden: 0 } },
	creaseAngleRad: 0.3,
	faces: { top: 0.045, lit: -0.015, shadow: -0.12 }
};

const camera = {
	bearingRad: -Math.PI / 4,
	elevationRad: 0.55,
	fill: 0.86,
	zoom: 1.32,
	marginM: 1.5
} as const;

const base = {
	seed: 15,
	site: { lengthM: 30, widthM: 30, cellSizeM: 5 },
	lattice: 'box',
	levelHeightM: 3,
	storeys: 3,
	system: 'stack',
	bodies: [],
	camera
} as const satisfies Omit<StudySpecimen, 'id' | 'title'>;

export const specimens: readonly StudySpecimen[] = [
	{
		...base,
		id: 'th-15-r3-a',
		title: 'th-15 R3-A: hero gable over a low valley roof',
		custom: build('th-15-r3-a', plaster, monolith(houseA))
	},
	{
		...base,
		id: 'th-15-r3-b',
		title: 'th-15 R3-B: deep stagger, broad low wing',
		camera: { ...camera, elevationRad: 0.56, zoom: 1.3 },
		custom: build('th-15-r3-b', plaster, monolith(houseB))
	},
	{
		...base,
		id: 'th-15-r3-c',
		title: 'th-15 R3-C: chunky cast crossover',
		camera: { ...camera, elevationRad: 0.53, zoom: 1.34 },
		custom: build('th-15-r3-c', plaster, monolith(houseC))
	},
	{
		...base,
		id: 'th-15-r3-d',
		title: 'th-15 R3-D: open-sky lightwell monolith',
		camera: { ...camera, elevationRad: 0.56, zoom: 1.3 },
		custom: build('th-15-r3-d', plaster, monolith(houseD))
	}
];

/** Ridge heights per variant, for the round report. */
export const ridgeRatios = Object.fromEntries(
	[houseA, houseB, houseC, houseD].map((spec, i) => {
		const h = resolve(spec);
		return [`r3-${'abcd'[i]}`, { tall: h.tallRidge, low: h.lowRidge, valley: h.valley, right: h.right }];
	})
);
