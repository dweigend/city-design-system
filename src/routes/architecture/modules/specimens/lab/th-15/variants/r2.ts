import type { Bounds3 } from '../../../../../../../lib/core/geometry';
import { readModelSurface, type Drawable, type Surface } from '../../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../../specimen';

/* Lab round 2 for th-15: two thick gable shells, the steep one open at the front, the wide low one
 * stepped back beside it. Profiles live in the (y, z) plane and extrude along +x; the open gable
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

	/** One planar convex face, wound to face away from `center`. */
	face(points: readonly P3[], center: P3) {
		const n = cross(sub(points[1], points[0]), sub(points[2], points[0]));
		const ordered = dot(n, sub(mean(points), center)) < 0 ? [...points].reverse() : points;
		const base = this.positions.length / 3;
		for (const p of ordered) this.positions.push(p[0], p[1], p[2]);
		for (let i = 1; i < ordered.length - 1; i++) this.indices.push(base, base + i, base + i + 1);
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

type House = Readonly<{
	t: number;
	tall: Readonly<{ width: number; eave: number; ridge: number; x: Range }>;
	low: Readonly<{ right: number; eave: number; pitchRad: number; peakY: number; x: Range }>;
	/** Skylight in the steep roof's -y slope: x range and s from ridge (0) to eave (1). */
	tallCut: Hole;
	/** Rear void of the low roof: x range, its depth down the outer slope from the ridge, and the
	 * strip of the inner slope kept at the valley. */
	lowCut: Readonly<{ x: Range; outerDepth: number; innerKeep: number }>;
	door: Readonly<{ x: Range; z: Range }>;
	windows: readonly Readonly<{ x: Range; z: Range }>[];
	/** Trim the steep roof below the valley inside the low vault (monolithic topology). */
	trimValley?: boolean;
}>;

/** The valley where the low roof's inner slope lands on the steep roof's -y slope. */
function valley(h: House): P2 {
	const tallSlope = (h.tall.ridge - h.tall.eave) / (h.tall.width / 2);
	const lowSlope = Math.tan(h.low.pitchRad);
	const peak = h.low.eave + lowSlope * (h.low.peakY - h.low.right);
	const y = (peak + lowSlope * h.low.peakY - h.tall.eave) / (tallSlope + lowSlope);
	return [y, h.tall.eave + tallSlope * y];
}

function lowPeak(h: House): P2 {
	return [h.low.peakY, h.low.eave + Math.tan(h.low.pitchRad) * (h.low.peakY - h.low.right)];
}

/** Wall hole s range for a vertical segment running from `top` down to `bottom`. */
const down = (top: number, bottom: number, [z0, z1]: Range): Range => [
	(top - z1) / (top - bottom),
	(top - z0) / (top - bottom)
];

function tallShell(h: House): Shell {
	const { width, eave, ridge, x } = h.tall;
	const [vy] = valley(h);
	const half = width / 2;
	const slopeHoles: Hole[] = [h.tallCut];
	if (h.trimValley) {
		// Below the valley the steep slope would stand buried inside the low vault: cut it away,
		// so the dividing wall ends in a horizontal beam with a triangular void above it.
		const sValley = (half - vy) / half;
		slopeHoles.push({ x: [h.low.x[0], x[1] - h.t], s: [sValley, 1] });
	}
	return {
		outer: [
			[0, 0],
			[width, 0],
			[width, eave],
			[half, ridge],
			[0, eave]
		],
		thickness: h.t,
		closed: true,
		x,
		capEnd: true,
		holes: {
			3: slopeHoles,
			4: [{ x: h.door.x, s: down(eave, 0, h.door.z) }]
		}
	};
}

function lowShell(h: House): Shell {
	const { right, eave, x } = h.low;
	const v = valley(h);
	const peak = lowPeak(h);
	const tallEnd = h.tall.x[1];
	const cut = h.lowCut;
	const floorS0 = (0 - right) / (v[0] - right);
	const innerLen = Math.hypot(peak[0] - v[0], peak[1] - v[1]);
	return {
		// valley → peak → eave → base → floor at the valley line → back up to the valley.
		outer: [v, peak, [right, eave], [right, 0], [v[0], 0]],
		thickness: h.t,
		closed: true,
		x,
		capEnd: true,
		// The +y wall closes the low body only behind the steep one, rising out of its back wall.
		segmentX: { 4: [tallEnd - h.t, x[1]] },
		holes: {
			0: [{ x: cut.x, s: [Math.min(0.95, cut.innerKeep / innerLen), 1] }],
			1: [{ x: cut.x, s: [0, cut.outerDepth] }],
			2: h.windows.map((w) => ({ x: w.x, s: down(eave, 0, w.z) })),
			// Beside the steep body the low floor stops at the steep wall.
			3: [{ x: [x[0], tallEnd - h.t], s: [floorS0, 1] }]
		}
	};
}

const deg = Math.PI / 180;

function variantParts(h: House, monolith: boolean) {
	if (monolith)
		return {
			monolith: (mesh: MeshBuilder) => {
				addShell(mesh, tallShell(h));
				addShell(mesh, lowShell(h));
			}
		};
	return {
		tall: (mesh: MeshBuilder) => void addShell(mesh, tallShell(h)),
		low: (mesh: MeshBuilder) => void addShell(mesh, lowShell(h))
	};
}

/* ---------- r2-a: refined r1-a ---------- */

const houseA: House = {
	t: 0.42,
	tall: { width: 4.8, eave: 3.4, ridge: 7.6, x: [0, 9.4] },
	low: { right: -4.6, eave: 3.1, pitchRad: 33 * deg, peakY: 0.3, x: [2.6, 13.4] },
	tallCut: { x: [2.3, 4.6], s: [0.16, 0.86] },
	lowCut: { x: [8.0, 12.7], outerDepth: 0.5, innerKeep: 0.5 },
	door: { x: [5.2, 6.3], z: [0.42, 2.45] },
	windows: [
		{ x: [3.6, 5.4], z: [0.95, 2.55] },
		{ x: [11.5, 12.2], z: [0.8, 2.6] }
	]
};

/* ---------- r2-b: refined r1-f, longer stagger and deeper forecourt ---------- */

const houseB: House = {
	t: 0.36,
	tall: { width: 5.0, eave: 3.6, ridge: 8.2, x: [0, 10.2] },
	low: { right: -5.0, eave: 3.1, pitchRad: 34 * deg, peakY: 0.4, x: [3.6, 15.4] },
	tallCut: { x: [2.8, 5.4], s: [0.14, 0.84] },
	lowCut: { x: [8.6, 14.8], outerDepth: 0.48, innerKeep: 0.45 },
	door: { x: [4.3, 5.4], z: [0.36, 2.4] },
	windows: [
		{ x: [4.6, 6.6], z: [0.95, 2.6] },
		{ x: [13.4, 14.1], z: [0.8, 2.65] }
	],
	trimValley: true
};

/* ---------- r2-c: crossover, heavier monolithic cast ---------- */

const houseC: House = {
	t: 0.52,
	tall: { width: 4.9, eave: 3.5, ridge: 7.9, x: [0, 9.8] },
	low: { right: -5.0, eave: 3.2, pitchRad: 35 * deg, peakY: 0.35, x: [3.0, 14.4] },
	tallCut: { x: [2.5, 4.9], s: [0.16, 0.86] },
	lowCut: { x: [8.4, 13.7], outerDepth: 0.5, innerKeep: 0.55 },
	door: { x: [4.0, 5.1], z: [0.52, 2.45] },
	windows: [
		{ x: [4.2, 6.0], z: [1.0, 2.6] },
		{ x: [12.4, 13.1], z: [0.85, 2.65] }
	],
	trimValley: true
};

/* ---------- r2-d: one continuous cast monolith ---------- */

const houseD: House = {
	t: 0.46,
	tall: { width: 4.8, eave: 3.4, ridge: 7.7, x: [0, 9.6] },
	low: { right: -4.8, eave: 3.1, pitchRad: 36 * deg, peakY: 0.25, x: [2.8, 13.8] },
	tallCut: { x: [2.4, 4.8], s: [0.15, 0.86] },
	lowCut: { x: [8.2, 13.1], outerDepth: 0.52, innerKeep: 0.5 },
	door: { x: [3.9, 5.0], z: [0.46, 2.4] },
	windows: [
		{ x: [4.0, 5.8], z: [0.95, 2.6] },
		{ x: [11.9, 12.6], z: [0.8, 2.65] }
	],
	trimValley: true
};

/* ---------- finishes ---------- */

const board = readModelSurface({ family: 'board', tone: 'white' }, 'normal', false);

const finishA: Finish = { surface: board, creaseAngleRad: 0.3 };
const finishB: Finish = {
	surface: { ...board, stroke: { color: '--model-ink', width: 1, opacity: 0.55, hidden: 0 } },
	creaseAngleRad: 0.3
};
/** Calm cast plaster: faint hairlines only, brighter roofs and a softer shaded wall. */
const plaster: Finish = {
	surface: { ...board, stroke: { color: '--model-ink', width: 0.8, opacity: 0.28, hidden: 0 } },
	creaseAngleRad: 0.3,
	faces: { top: 0.045, lit: -0.015, shadow: -0.12 }
};

const camera = {
	bearingRad: -Math.PI / 4,
	elevationRad: 0.6,
	fill: 0.86,
	zoom: 1,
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
		id: 'th-15-r2-a',
		title: 'th-15 R2-A: twin shells, L-shaped low roof',
		custom: build('th-15-r2-a', finishA, variantParts(houseA, false))
	},
	{
		...base,
		id: 'th-15-r2-b',
		title: 'th-15 R2-B: long stagger, deep forecourt',
		custom: build('th-15-r2-b', finishB, variantParts(houseB, false))
	},
	{
		...base,
		id: 'th-15-r2-c',
		title: 'th-15 R2-C: heavy cast crossover',
		camera: { ...camera, elevationRad: 0.62, bearingRad: -0.82, fill: 0.84 },
		custom: build('th-15-r2-c', plaster, variantParts(houseC, false))
	},
	{
		...base,
		id: 'th-15-r2-d',
		title: 'th-15 R2-D: one continuous cast monolith',
		camera: { ...camera, elevationRad: 0.62, fill: 0.85 },
		custom: build('th-15-r2-d', plaster, variantParts(houseD, true))
	}
];
