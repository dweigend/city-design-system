import type { Bounds3 } from '../../../../../../../lib/core/geometry';
import { readModelSurface, type Drawable } from '../../../../../../../lib/scene/surface';
import type { StudySpecimen } from '../../../specimen';

/* Lab round 1, builder A: three hand-built topologies for th-15 (two gables, one hollow and
 * open at the front, the tall one beside a wide low one). Quick and dirty: profiles live in the
 * (y, z) plane and extrude along +x; the open gable ends face -x, the long windowed wall -y. */

type P2 = readonly [number, number];
type P3 = readonly [number, number, number];
type Hole = Readonly<{ x: readonly [number, number]; s: readonly [number, number] }>;

const surface = readModelSurface({ family: 'board', tone: 'white' }, 'normal', false);
const creaseAngleRad = 0.35;

class MeshBuilder {
	readonly positions: number[] = [];
	readonly indices: number[] = [];

	/** One planar convex face with its own vertices, wound to face away from `center`. */
	face(points: readonly P3[], center: P3) {
		const [a, b, c] = points;
		const u = sub(b, a);
		const v = sub(c, a);
		const n = cross(u, v);
		const mid = mean(points);
		const flip = dot(n, sub(mid, center)) < 0;
		const ordered = flip ? [...points].reverse() : points;
		const base = this.positions.length / 3;
		for (const p of ordered) this.positions.push(p[0], p[1], p[2]);
		for (let i = 1; i < ordered.length - 1; i++) this.indices.push(base, base + i, base + i + 1);
	}

	/** A hexahedron: `low` and `high` are matching quads at either end. */
	hex(low: readonly P3[], high: readonly P3[]) {
		const center = mean([...low, ...high]);
		this.face(low, center);
		this.face(high, center);
		for (let i = 0; i < 4; i++) {
			const j = (i + 1) % 4;
			this.face([low[i], low[j], high[j], high[i]], center);
		}
	}

	/** A convex (y, z) polygon extruded between x0 and x1. */
	slab(polygon: readonly P2[], x0: number, x1: number) {
		const low = polygon.map(([y, z]): P3 => [x0, y, z]);
		const high = polygon.map(([y, z]): P3 => [x1, y, z]);
		const center = mean([...low, ...high]);
		this.face(low, center);
		this.face(high, center);
		for (let i = 0; i < polygon.length; i++) {
			const j = (i + 1) % polygon.length;
			this.face([low[i], low[j], high[j], high[i]], center);
		}
	}

	box(min: P3, max: P3) {
		this.slab(
			[
				[min[1], min[2]],
				[max[1], min[2]],
				[max[1], max[2]],
				[min[1], max[2]]
			],
			min[0],
			max[0]
		);
	}
}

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
const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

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

/** A thick shell of an outer profile and its inset, extruded along x, with holes cut through
 * chosen segments. Segment i runs from point i to point i + 1; `s` runs along it from 0 to 1. */
type Shell = Readonly<{
	outer: readonly P2[];
	thickness: number;
	closed: boolean;
	/** Per-segment x ranges; absent segments use `x`. */
	x: readonly [number, number];
	segmentX?: Readonly<Record<number, readonly [number, number]>>;
	/** Per-segment s range, for splitting a segment between two extrusion ranges. */
	segmentS?: Readonly<Record<number, readonly [number, number]>>;
	holes?: Readonly<Record<number, readonly Hole[]>>;
	skip?: readonly number[];
}>;

function addShell(mesh: MeshBuilder, shell: Shell, inner = inset(shell.outer, shell.thickness, shell.closed)) {
	const { outer, closed } = shell;
	const count = closed ? outer.length : outer.length - 1;
	for (let i = 0; i < count; i++) {
		if (shell.skip?.includes(i)) continue;
		const j = (i + 1) % outer.length;
		const [x0, x1] = shell.segmentX?.[i] ?? shell.x;
		const [s0, s1] = shell.segmentS?.[i] ?? [0, 1];
		addPanel(mesh, [outer[i], outer[j]], [inner[i], inner[j]], [x0, x1], [s0, s1], shell.holes?.[i] ?? []);
	}
	return inner;
}

function addPanel(
	mesh: MeshBuilder,
	outer: readonly [P2, P2],
	inner: readonly [P2, P2],
	[x0, x1]: readonly [number, number],
	[s0, s1]: readonly [number, number],
	holes: readonly Hole[]
) {
	const xs = [x0, x1, ...holes.flatMap(({ x }) => x)]
		.filter((x) => x >= x0 && x <= x1)
		.sort((a, b) => a - b)
		.filter((x, i, all) => i === 0 || x - all[i - 1] > 1e-6);
	for (let k = 0; k < xs.length - 1; k++) {
		const [xa, xb] = [xs[k], xs[k + 1]];
		const cuts = holes
			.filter(({ x }) => x[0] <= xa + 1e-6 && x[1] >= xb - 1e-6)
			.map(({ s }) => s)
			.sort((a, b) => a[0] - b[0]);
		let from = s0;
		const runs: [number, number][] = [];
		for (const [c0, c1] of cuts) {
			if (c0 > from) runs.push([from, Math.min(c0, s1)]);
			from = Math.max(from, c1);
		}
		if (from < s1) runs.push([from, s1]);
		for (const [a, b] of runs) {
			if (b - a < 1e-6) continue;
			const quad = [lerp(...outer, a), lerp(...outer, b), lerp(...inner, b), lerp(...inner, a)];
			mesh.hex(
				quad.map(([y, z]): P3 => [xa, y, z]),
				quad.map(([y, z]): P3 => [xb, y, z])
			);
		}
	}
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

function build(id: string, parts: Readonly<Record<string, (mesh: MeshBuilder) => void>>) {
	return () => {
		const drawables: Drawable[] = [];
		const all: number[] = [];
		for (const [name, draw] of Object.entries(parts)) {
			const mesh = new MeshBuilder();
			draw(mesh);
			all.push(...mesh.positions);
			drawables.push({
				...surface,
				id: `${id}/${name}`,
				creaseAngleRad,
				shape: { kind: 'mesh', positions: mesh.positions, indices: mesh.indices }
			});
		}
		return { drawables, focus: readBounds(all) };
	};
}

/** Wall hole s range for a vertical segment from `top` down to `bottom`. */
const down = (top: number, bottom: number, z0: number, z1: number): [number, number] => [
	(top - z1) / (top - bottom),
	(top - z0) / (top - bottom)
];
/** Wall hole s range for a vertical segment from `bottom` up to `top`. */
const up = (bottom: number, top: number, z0: number, z1: number): [number, number] => [
	(z0 - bottom) / (top - bottom),
	(z1 - bottom) / (top - bottom)
];

/** The convex end cap of a closed ring's inset, placed between x0 and x1. */
function endWall(mesh: MeshBuilder, polygon: readonly P2[], x0: number, x1: number) {
	mesh.slab(polygon, x0, x1);
}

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

/* ---------- r1-a: two parallel hollow gable shells ---------- */

const a = {
	t: 0.3,
	tall: { y0: 0, y1: 4.6, eave: 3.4, ridge: 7.2, x: [0, 9.2] as const },
	low: { right: -4.4, eave: 3.5, peakY: 0.9, peak: 5.5, x: [3, 12.2] as const }
};

function r1aTall(mesh: MeshBuilder) {
	const { y0, y1, eave, ridge, x } = a.tall;
	const mid = (y0 + y1) / 2;
	const outer: P2[] = [
		[y0, 0],
		[y1, 0],
		[y1, eave],
		[mid, ridge],
		[y0, eave]
	];
	const inner = addShell(mesh, {
		outer,
		thickness: a.t,
		closed: true,
		x,
		holes: {
			// The tall roof's -y slope opens beside the low gable's front.
			3: [{ x: [1.0, 3.4], s: [0.3, 0.82] }],
			// Doorway in the shared wall.
			4: [{ x: [4.4, 5.4], s: down(eave, 0, a.t, 2.4) }]
		}
	});
	endWall(mesh, inner, x[1] - a.t, x[1]);
}

function lowProfile(): P2[] {
	const { right, eave, peakY, peak } = a.low;
	// The short back slope rests on the tall roof's -y slope.
	const tallSlope = (a.tall.ridge - a.tall.eave) / ((a.tall.y1 - a.tall.y0) / 2);
	const lowSlope = (peak - eave) / (peakY - right);
	const meetY = (peak + lowSlope * peakY - a.tall.eave) / (tallSlope + lowSlope);
	const meetZ = a.tall.eave + tallSlope * meetY;
	return [
		[meetY, meetZ],
		[peakY, peak],
		[right, eave],
		[right, 0]
	];
}

function r1aLow(mesh: MeshBuilder) {
	const { eave, x } = a.low;
	const top = lowProfile();
	const split = a.tall.x[1];
	const roofCut: Hole = { x: [7.0, 11.2], s: [0.04, 0.62] };
	const windows: Hole[] = [
		{ x: [4.0, 5.6], s: down(eave, 0, 1.0, 2.6) },
		{ x: [10.5, 11.1], s: down(eave, 0, 1.1, 2.9) }
	];
	// Front run: open toward the tall shell, whose wall it shares.
	addShell(mesh, {
		outer: [...top, [0.15, 0]],
		thickness: a.t,
		closed: false,
		x: [x[0], split],
		holes: { 0: [{ x: [7.0, 11.2], s: [0, 1] }], 1: [roofCut], 2: windows }
	});
	// Rear run beyond the tall shell: a closed ring with its own back wall.
	const meetY = top[0][0];
	const inner = addShell(mesh, {
		outer: [...top, [meetY, 0]],
		thickness: a.t,
		closed: true,
		x: [split, x[1]],
		holes: { 0: [{ x: [7.0, 11.2], s: [0, 1] }], 1: [roofCut], 2: windows }
	});
	endWall(mesh, inner, x[1] - a.t, x[1]);
}

/* ---------- r1-b: one folded M-ribbon ---------- */

const b = { t: 0.35, tallX: [0, 9.2] as const, lowX: [3, 12.2] as const };
const mProfile: P2[] = [
	[-4.4, 0],
	[4.6, 0],
	[4.6, 3.4],
	[2.3, 7.2],
	[0.2, 4.3],
	[-1.9, 5.3],
	[-4.4, 3.5]
];

function r1bRibbon(mesh: MeshBuilder) {
	const valleyS = (mProfile[4][0] - mProfile[0][0]) / (mProfile[1][0] - mProfile[0][0]);
	const shell = {
		outer: mProfile,
		thickness: b.t,
		closed: true,
		x: b.tallX,
		segmentX: { 4: b.lowX, 5: b.lowX, 6: b.lowX },
		holes: {
			3: [{ x: [1.2, 4.6], s: [0.12, 0.72] }],
			5: [{ x: [6.4, 10.8], s: [0.08, 0.78] }],
			6: [{ x: [8.0, 9.4], s: down(3.5, 0, 1.0, 2.5) }]
		}
	} as const;
	// The floor is one segment split at the valley so each half follows its own run.
	const inner = addShell(mesh, { ...shell, skip: [0] });
	addShell(mesh, { ...shell, segmentS: { 0: [0, valleyS] }, segmentX: { 0: b.lowX }, skip: [1, 2, 3, 4, 5, 6] });
	addShell(mesh, { ...shell, segmentS: { 0: [valleyS, 1] }, segmentX: { 0: b.tallX }, skip: [1, 2, 3, 4, 5, 6] });
	const floor = inner[0][1];
	const valley = inner[4];
	endWall(mesh, [[valley[0], floor], inner[1], inner[2], inner[3], valley], b.tallX[1] - b.t, b.tallX[1]);
	endWall(mesh, [valley, inner[5], inner[6], inner[0], [valley[0], floor]], b.lowX[1] - b.t, b.lowX[1]);
}

/* ---------- r1-c: two halls and a recessed bridge around an open court ---------- */

const c = {
	t: 0.45,
	tall: { y0: 1.8, y1: 6.6, eave: 3.6, ridge: 7.6, x: [0, 9.2] as const },
	low: { y0: -5.0, y1: -0.6, eave: 3.2, ridge: 4.6, x: [2.5, 12.2] as const },
	bridge: { x: [4.4, 6.8] as const, under: 2.6, top: 3.1 }
};

function r1cTall(mesh: MeshBuilder) {
	const { y0, y1, eave, ridge, x } = c.tall;
	const inner = addShell(mesh, {
		outer: [
			[y0, 0],
			[y1, 0],
			[y1, eave],
			[(y0 + y1) / 2, ridge],
			[y0, eave]
		],
		thickness: c.t,
		closed: true,
		x,
		holes: {
			// A slot from the ridge side down through the court wall to the floor.
			3: [{ x: [1.4, 4.0], s: [0.3, 1] }],
			4: [
				{ x: [1.4, 4.0], s: [0, (eave - c.t) / eave] },
				{ x: [5.0, 6.2], s: down(eave, 0, c.t, 2.4) }
			]
		}
	});
	mesh.slab(inner, x[1] - c.t, x[1]);
}

function r1cLow(mesh: MeshBuilder) {
	const { y0, y1, eave, ridge, x } = c.low;
	const inner = addShell(mesh, {
		outer: [
			[y0, 0],
			[y1, 0],
			[y1, eave],
			[(y0 + y1) / 2, ridge],
			[y0, eave]
		],
		thickness: c.t,
		closed: true,
		x,
		holes: {
			1: [{ x: [5.0, 6.2], s: up(0, eave, c.t, 2.4) }],
			// A slot from the -y roof slope through the eave and the long wall to the floor.
			3: [{ x: [6.6, 10.4], s: [0.18, 1] }],
			4: [
				{ x: [6.6, 10.4], s: [0, (eave - c.t) / eave] },
				{ x: [3.6, 5.0], s: down(eave, 0, 1.0, 2.4) }
			]
		}
	});
	mesh.slab(inner, x[1] - c.t, x[1]);
}

function r1cCourt(mesh: MeshBuilder) {
	const { x, under, top } = c.bridge;
	const ya = c.low.y1 - 0.1;
	const yb = c.tall.y0 + 0.1;
	mesh.box([x[0], ya, under], [x[1], yb, top]);
	mesh.box([0, ya, 0], [c.low.x[1], yb, 0.15]);
}

export const specimens: readonly StudySpecimen[] = [
	{
		...base,
		id: 'th-15-r1-a',
		title: 'th-15 R1-A: two parallel hollow gable shells',
		custom: build('th-15-r1-a', { tall: r1aTall, low: r1aLow })
	},
	{
		...base,
		id: 'th-15-r1-b',
		title: 'th-15 R1-B: one folded M-ribbon monolith',
		custom: build('th-15-r1-b', { ribbon: r1bRibbon })
	},
	{
		...base,
		id: 'th-15-r1-c',
		title: 'th-15 R1-C: two halls and a bridge around an open court',
		custom: build('th-15-r1-c', { tall: r1cTall, low: r1cLow, court: r1cCourt })
	}
];
