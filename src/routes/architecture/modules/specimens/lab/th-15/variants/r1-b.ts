import type { Bounds3 } from '$lib/core/geometry';
import { readModelSurface, type Drawable } from '$lib/scene/surface';

/** Lab round 1, builder B: three wild topological readings of th-15, two interlocking white
 * gable shells with open front gables, roof cuts and a windowed long wall. Ridges run along +X,
 * open gables face -X, the long windowed wall faces -Y. */

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];

/** A convex prism: a cap polygon swept along one axis. */
type Solid = Readonly<{ bottom: readonly P3[]; top: readonly P3[] }>;

type LabSpecimen = Readonly<{
	id: string;
	title: string;
	seed: number;
	site: Readonly<{ lengthM: number; widthM: number; cellSizeM: number }>;
	lattice: 'box';
	levelHeightM: number;
	storeys: number;
	system: 'stack';
	bodies: readonly [];
	camera: Readonly<{
		bearingRad: number;
		elevationRad: number;
		fill: number;
		zoom: number;
		marginM: number;
	}>;
	custom: () => Readonly<{ drawables: readonly Drawable[]; focus?: Bounds3 }>;
}>;

// ---------- solids ----------

/** Polygon in the (y, z) plane swept along x from x0 to x1. */
function sweepX(poly: readonly P2[], x0: number, x1: number): Solid {
	return {
		bottom: poly.map(([y, z]) => [x0, y, z] as P3),
		top: poly.map(([y, z]) => [x1, y, z] as P3)
	};
}

function rect(a0: number, a1: number, b0: number, b1: number): P2[] {
	return [
		[a0, b0],
		[a1, b0],
		[a1, b1],
		[a0, b1]
	];
}

type Transform = (p: P3) => P3;

function place(dx: number, dy: number, rotRad = 0): Transform {
	const c = Math.cos(rotRad);
	const s = Math.sin(rotRad);
	return ([x, y, z]) => [x * c - y * s + dx, x * s + y * c + dy, z];
}

function moveSolid(solid: Solid, t: Transform): Solid {
	return { bottom: solid.bottom.map(t), top: solid.top.map(t) };
}

// ---------- mesh with unshared vertices per face ----------

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mean = (ps: readonly P3[]): P3 => {
	const n = ps.length;
	return [
		ps.reduce((s, p) => s + p[0], 0) / n,
		ps.reduce((s, p) => s + p[1], 0) / n,
		ps.reduce((s, p) => s + p[2], 0) / n
	];
};

function emitFace(face: readonly P3[], centre: P3, positions: number[], indices: number[]) {
	const normal = cross(sub(face[1], face[0]), sub(face[2], face[0]));
	const ordered = dot(normal, sub(mean(face), centre)) < 0 ? [...face].reverse() : face;
	const base = positions.length / 3;
	for (const p of ordered) positions.push(p[0], p[1], p[2]);
	for (let i = 1; i < ordered.length - 1; i++) indices.push(base, base + i, base + i + 1);
}

function emitSolid(solid: Solid, positions: number[], indices: number[]) {
	const { bottom, top } = solid;
	const centre = mean([...bottom, ...top]);
	emitFace(bottom, centre, positions, indices);
	emitFace(top, centre, positions, indices);
	const n = bottom.length;
	for (let a = 0; a < n; a++) {
		const b = (a + 1) % n;
		emitFace([bottom[a], bottom[b], top[b], top[a]], centre, positions, indices);
	}
}

function toMesh(solids: readonly Solid[]) {
	const positions: number[] = [];
	const indices: number[] = [];
	for (const solid of solids) emitSolid(solid, positions, indices);
	return { positions, indices };
}

function boundsOf(solids: readonly Solid[]): Bounds3 {
	const min: [number, number, number] = [Infinity, Infinity, 0];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (const { bottom, top } of solids)
		for (const p of [...bottom, ...top])
			for (let i = 0; i < 3; i++) {
				if (i < 2) min[i] = Math.min(min[i], p[i]);
				max[i] = Math.max(max[i], p[i]);
			}
	return { min, max };
}

// ---------- gable shell (local: ridge along x, centred on y = 0) ----------

type Opening = Readonly<{ x: readonly [number, number]; z: readonly [number, number] }>;
type RoofCut = Readonly<{ x: readonly [number, number]; y: readonly [number, number] }>;

type Gable = Readonly<{
	length: number;
	halfWidth: number;
	eave: number;
	ridge: number;
	wall: number;
	roof: number;
	plinth: number;
	/** Closed back gable wall at +x. */
	back: boolean;
	leftOpenings?: readonly Opening[];
	rightOpenings?: readonly Opening[];
	/** Rectangular cuts in roof slabs, y measured in local plan (negative = right slope). */
	roofCuts?: readonly RoofCut[];
	/** Skip walls: drops the side wall where the shell meets its partner. */
	omitLeftWall?: boolean;
	omitRightWall?: boolean;
	/** Trim the wall run to an x range (for walls hidden inside a partner). */
	leftWallX?: readonly [number, number];
	rightWallX?: readonly [number, number];
}>;

/** A wall slab y-range [y0, y1] along x-range with rectangular openings. */
function wallWithOpenings(
	y0: number,
	y1: number,
	xr: readonly [number, number],
	top: number,
	openings: readonly Opening[]
): Solid[] {
	const sorted = [...openings].sort((a, b) => a.x[0] - b.x[0]);
	const solids: Solid[] = [];
	let cursor = xr[0];
	const plate = (xa: number, xb: number, za: number, zb: number) => {
		if (xb - xa > 1e-4 && zb - za > 1e-4) solids.push(sweepX(rect(y0, y1, za, zb), xa, xb));
	};
	for (const { x, z } of sorted) {
		plate(cursor, x[0], 0, top);
		plate(x[0], x[1], 0, z[0]);
		plate(x[0], x[1], z[1], top);
		cursor = x[1];
	}
	plate(cursor, xr[1], 0, top);
	return solids;
}

function gableSolids(g: Gable): Solid[] {
	const { length: L, halfWidth: w, eave: h, ridge: H, wall: t, roof: r, plinth } = g;
	const tan = (H - h) / w;
	const sec = Math.sqrt(1 + tan * tan);
	const outerZ = (y: number) => h + (w - Math.abs(y)) * tan;
	const innerZ = (y: number) => outerZ(y) - r * sec;
	const solids: Solid[] = [];

	// floor plinth
	solids.push(sweepX(rect(-w, w, 0, plinth), 0, L));

	// side walls (left = +y, right = -y)
	if (!g.omitLeftWall)
		solids.push(...wallWithOpenings(w - t, w, g.leftWallX ?? [0, L], h, g.leftOpenings ?? []));
	if (!g.omitRightWall)
		solids.push(...wallWithOpenings(-w, -w + t, g.rightWallX ?? [0, L], h, g.rightOpenings ?? []));

	// roof slabs, split around cuts along x and y
	const slab = (ya: number, yb: number, xa: number, xb: number) => {
		if (yb - ya < 1e-4 || xb - xa < 1e-4) return;
		solids.push(
			sweepX(
				[
					[ya, outerZ(ya)],
					[yb, outerZ(yb)],
					[yb, innerZ(yb)],
					[ya, innerZ(ya)]
				],
				xa,
				xb
			)
		);
	};
	const sides: Array<readonly [number, number]> = [
		[0, w],
		[-w, 0]
	];
	for (const [s0, s1] of sides) {
		const cuts = (g.roofCuts ?? [])
			.filter(({ y }) => y[0] >= s0 - 1e-6 && y[1] <= s1 + 1e-6)
			.sort((a, b) => a.x[0] - b.x[0]);
		let cursor = 0;
		for (const { x, y } of cuts) {
			slab(s0, s1, cursor, x[0]);
			slab(s0, y[0], x[0], x[1]);
			slab(y[1], s1, x[0], x[1]);
			cursor = x[1];
		}
		slab(s0, s1, cursor, L);
	}

	// back gable wall
	const pentagon = (inset: number): P2[] => [
		[-w + inset, 0],
		[w - inset, 0],
		[w - inset, Math.min(h, outerZ(w - inset))],
		[0, H - inset * sec],
		[-w + inset, Math.min(h, outerZ(-w + inset))]
	];
	if (g.back) solids.push(sweepX(pentagon(0), L - t, L));
	return solids;
}

// ---------- surface ----------

const plaster = readModelSurface({ family: 'board', tone: 'white' }, 'normal', false);

function build(id: string, solids: readonly Solid[]) {
	const mesh = toMesh(solids);
	const drawable: Drawable = {
		...plaster,
		id: `${id}-shell`,
		shape: { kind: 'mesh', positions: mesh.positions, indices: mesh.indices }
	};
	return { drawables: [drawable] as readonly Drawable[], focus: boundsOf(solids) };
}

const camera = {
	bearingRad: -Math.PI / 4,
	elevationRad: 0.6,
	fill: 0.96,
	zoom: 1.15,
	marginM: 1
} as const;

const base = {
	seed: 15,
	site: { lengthM: 25, widthM: 25, cellSizeM: 5 },
	lattice: 'box',
	levelHeightM: 3,
	storeys: 4,
	system: 'stack',
	bodies: []
} as const;

// ---------- r1-d: cross / L interlock, lower gable turned transverse ----------

function variantD() {
	const steep: Gable = {
		length: 12,
		halfWidth: 3.1,
		eave: 3.4,
		ridge: 8,
		wall: 0.35,
		roof: 0.35,
		plinth: 0.2,
		back: true,
		rightOpenings: [{ x: [4.0, 5.6], z: [0.2, 2.6] }],
		roofCuts: [{ x: [1.2, 3.6], y: [-2.5, -0.7] }]
	};
	// The wide low gable runs across the steep one at an oblique 90° turn, its ridge along -y,
	// pushing out of the steep body's right flank toward the viewer.
	const broad: Gable = {
		length: 10.5,
		halfWidth: 3.9,
		eave: 3.0,
		ridge: 5.6,
		wall: 0.35,
		roof: 0.35,
		plinth: 0.2,
		back: false,
		leftOpenings: [{ x: [2.0, 3.6], z: [1.0, 2.4] }],
		rightOpenings: [{ x: [6.4, 8.6], z: [0.2, 2.8] }],
		roofCuts: [{ x: [4.4, 7.4], y: [-3.0, -0.8] }],
		leftWallX: [0, 6.8]
	};
	const steepAt = place(-6.5, 2.2);
	// rotate -90°: local +x → world -y, so the open front of the broad gable faces +y side
	// and its body runs out toward -y; local x 0 sits inside the steep shell.
	const broadAt = place(1.0, 4.2, -Math.PI / 2);
	return [
		...gableSolids(steep).map((s) => moveSolid(s, steepAt)),
		...gableSolids(broad).map((s) => moveSolid(s, broadAt)),
		// open vaulted portal: a thick lintel frame where the broad gable leaves the steep body
		...portalFrame(place(1.0, -6.3, -Math.PI / 2), 3.9, 3.0, 5.6, 0.5)
	];
}

/** A free-standing gable frame ring (an open vaulted portal) at local x = 0. */
function portalFrame(at: Transform, w: number, h: number, H: number, depth: number): Solid[] {
	const g: Gable = {
		length: depth,
		halfWidth: w,
		eave: h,
		ridge: H,
		wall: 0.45,
		roof: 0.45,
		plinth: 0.2,
		back: false
	};
	return gableSolids(g).map((s) => moveSolid(s, at));
}

// ---------- r1-e: heavy monolithic shells with carved voids ----------

function variantE() {
	const thick = 0.65;
	const steep: Gable = {
		length: 10.5,
		halfWidth: 3.4,
		eave: 3.6,
		ridge: 8.2,
		wall: thick,
		roof: 0.7,
		plinth: 0.55,
		back: true,
		rightOpenings: [{ x: [1.0, 2.4], z: [0.55, 2.8] }],
		roofCuts: [{ x: [3.0, 5.6], y: [-2.6, -0.6] }]
	};
	const broad: Gable = {
		length: 13,
		halfWidth: 4.0,
		eave: 3.3,
		ridge: 5.9,
		wall: thick,
		roof: 0.6,
		plinth: 0.55,
		back: true,
		leftWallX: [11.1, 13],
		rightOpenings: [
			{ x: [2.4, 4.6], z: [1.1, 2.9] },
			{ x: [9.6, 10.6], z: [1.0, 2.9] }
		],
		roofCuts: [{ x: [6.4, 9.6], y: [0.6, 3.0] }]
	};
	const steepAt = place(-6.2, 2.6);
	const broadAt = place(-6.8, -2.6);
	// transverse cross wall in the broad chamber: a portal door below, a triangular gap above
	const crossWall = interiorPortalWall(-3.2, thick, {
		yc: -2.6,
		w: 4.0,
		eave: 3.3,
		ridge: 5.9,
		roof: 0.6,
		wall: thick,
		plinth: 0.55,
		yHi: -0.8
	});
	return [
		...gableSolids(steep).map((s) => moveSolid(s, steepAt)),
		...gableSolids(broad).map((s) => moveSolid(s, broadAt)),
		...crossWall
	];
}

type Chamber = Readonly<{
	yc: number;
	w: number;
	eave: number;
	ridge: number;
	roof: number;
	wall: number;
	plinth: number;
	yHi: number;
}>;

function dedupe(poly: readonly P2[]): P2[] {
	return poly.filter((p, i) => {
		const q = poly[(i + 1) % poly.length];
		return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
	});
}

/** An x-wall at [x, x + t] filling the broad chamber's section: a door below the eave line and a
 * triangular void framed by two sloped strips under the roof. */
function interiorPortalWall(x: number, t: number, c: Chamber): Solid[] {
	const tan = (c.ridge - c.eave) / c.w;
	const sec = Math.sqrt(1 + tan * tan);
	const innerZ = (y: number) => c.eave + (c.w - Math.abs(y - c.yc)) * tan - c.roof * sec;
	const yLo = c.yc - c.w + c.wall;
	const yHi = c.yHi;
	const zb = 3.0;
	const door: [number, number] = [c.yc - 0.8, c.yc + 0.8];
	const frame = 0.6;
	const rz = innerZ(c.yc);
	const solids: Solid[] = [];
	const at = (poly: readonly P2[]) => solids.push(xWall(poly, x, t));
	at(rect(yLo, door[0], c.plinth, zb));
	at(rect(door[1], yHi, c.plinth, zb));
	at(rect(door[0], door[1], 2.6, zb));
	at(
		dedupe([
			[yLo, zb],
			[yLo + frame, zb],
			[c.yc, rz - frame * 1.4],
			[c.yc, rz],
			[yLo, Math.max(zb, innerZ(yLo))]
		])
	);
	at(
		dedupe([
			[yHi - frame, zb],
			[yHi, zb],
			[yHi, Math.max(zb, innerZ(yHi))],
			[c.yc, rz],
			[c.yc, rz - frame * 1.4]
		])
	);
	return solids;
}

/** A polygon in the (y, z) plane swept along x from x to x + t. */
function xWall(poly: readonly P2[], x: number, t: number): Solid {
	return sweepX(poly, x, x + t);
}

// ---------- r1-f: staggered slender paper twin shell ----------

function variantF() {
	const card = 0.28;
	const steep: Gable = {
		length: 10,
		halfWidth: 3.0,
		eave: 3.6,
		ridge: 8.6,
		wall: card,
		roof: card,
		plinth: 0.12,
		back: true,
		roofCuts: [
			{ x: [1.6, 8.2], y: [0.35, 2.55] },
			{ x: [3.0, 7.0], y: [-2.55, -0.35] }
		],
		rightOpenings: [{ x: [6.6, 8.0], z: [0.12, 2.5] }]
	};
	const broad: Gable = {
		length: 13,
		halfWidth: 4.1,
		eave: 3.0,
		ridge: 5.5,
		wall: card,
		roof: card,
		plinth: 0.12,
		back: true,
		leftWallX: [4.2, 13],
		rightOpenings: [
			{ x: [1.4, 3.6], z: [0.9, 2.4] },
			{ x: [11.0, 11.8], z: [0.8, 2.5] }
		],
		roofCuts: [
			{ x: [3.6, 11.6], y: [0.35, 3.75] },
			{ x: [8.4, 11.6], y: [-3.75, -0.35] }
		]
	};
	// exaggerated stagger: steep projects far forward, broad pushed far back
	const steepAt = place(-10.4, 3.4);
	const broadAt = place(-4.6, -2.3);
	return [
		...gableSolids(steep).map((s) => moveSolid(s, steepAt)),
		...gableSolids(broad).map((s) => moveSolid(s, broadAt))
	];
}

export const specimens: readonly LabSpecimen[] = [
	{
		...base,
		id: 'th-15-r1-d',
		title: 'Th-15 R1-D · transverse interlocking gables',
		camera,
		custom: () => build('th-15-r1-d', variantD())
	},
	{
		...base,
		id: 'th-15-r1-e',
		title: 'Th-15 R1-E · monolithic carved gables',
		camera,
		custom: () => build('th-15-r1-e', variantE())
	},
	{
		...base,
		id: 'th-15-r1-f',
		title: 'Th-15 R1-F · staggered paper twin shell',
		camera,
		custom: () => build('th-15-r1-f', variantF())
	}
];
