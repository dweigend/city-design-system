import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene, type Look } from '../../../lab/kit';
import { AirAssembly, type SlotGrid } from './slot-body';

/** AIR th-17: massive pale-blue harbour cone, split by a stair canyon, under a giant A-portal,
 * a leaning carapace shell and a dark observatory orb. Mass (lathed solids, carved podium,
 * inserted pods) against filigree (cantilevered decks, railings, mullions, struts, bridges). */

const GRID: SlotGrid = { cellM: [2.8, 2.8, 3.2] };
const BEARING = -0.58;
/** View frame: R = screen right, F = toward the camera. */
const R: Vec2 = [Math.cos(BEARING), Math.sin(BEARING)];
const F: Vec2 = [Math.sin(BEARING), -Math.cos(BEARING)];
const at = (r: number, f: number): Vec2 => [R[0] * r + F[0] * f, R[1] * r + F[1] * f];
const ang = (v: Vec2) => Math.atan2(v[1], v[0]);
const TAU = Math.PI * 2;

const pb = look('paleblue');
const pbDeep = look('paleblue', { grain: { amount: 0.06, cellM: 0.8 } });
const white = look('white');
const stone = look('stone');
const dark = look('dark');
const charcoal = look('charcoal');
const gold = look('gold');
const red = look('red');

type Params = Readonly<{
	id: string;
	title: string;
	coneR0: number;
	coneR1: number;
	coneTop: number;
	rightTop: number;
	atriumR: number;
	canyonHw: number;
	podiumTop: number;
	canyonDepthY: number;
	legS: number;
	shellR0: number;
	shellR1: number;
	shellT: number;
	shellZ0: number;
	shellZ1: number;
	sphereR: number;
	upperDeckR: number;
	prowX0: number;
	goldZ0: number;
	goldZ1: number;
	pods: number;
	filigree: boolean;
	/** Upper-left deck under the orb: r1 curved prow or the broad angular platform. */
	deck?: 'curved' | 'angular';
	/** Gallery band start angle offset from the canyon (wider = wraps more of the front). */
	goldWrap?: number;
	goldLook?: Look;
}>;

// ------------------------------------------------------------ lathe solids --------------------

type Lathe = Readonly<{
	c?: Vec2;
	z0: number;
	z1: number;
	ro0: number;
	ro1: number;
	ri0: number;
	ri1: number;
	/** Angular range per radius (lets a canyon wall stay a straight plane). */
	span: (r: number) => readonly [number, number];
	/** Top-ring centre shift: leaning shells. */
	top?: Vec2;
	n?: number;
}>;

const fullSpan = () => [0, TAU] as const;
const fixedSpan = (a0: number, a1: number) => () => [a0, a1] as const;

/** Closed annular sector between a bottom and a top ring: cones, shells, bands, decks. */
function lathe(b: Builder, L: Lathe, lk: Look) {
	const n = L.n ?? 48;
	const c = L.c ?? [0, 0];
	const t = L.top ?? [0, 0];
	const [s0, s1] = L.span(L.ro0);
	const full = s1 - s0 >= TAU - 1e-6;
	const m = full ? n : n + 1;
	const rings: [number, number, Vec2][] = [
		[L.ro0, L.z0, c],
		[L.ro1, L.z1, [c[0] + t[0], c[1] + t[1]]],
		[L.ri1, L.z1, [c[0] + t[0], c[1] + t[1]]],
		[L.ri0, L.z0, c]
	];
	const positions: number[] = [];
	for (const [r, z, o] of rings) {
		const [a0, a1] = L.span(Math.max(r, 1e-3));
		for (let k = 0; k < m; k++) {
			const a = a0 + ((a1 - a0) * k) / n;
			positions.push(o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, z);
		}
	}
	const id = (q: number, k: number) => (q % 4) * m + k;
	const indices: number[] = [];
	for (let q = 0; q < 4; q++)
		for (let k = 0; k < n; k++) {
			const j = (k + 1) % m;
			indices.push(id(q, k), id(q, j), id(q + 1, j), id(q, k), id(q + 1, j), id(q + 1, k));
		}
	if (!full)
		indices.push(id(0, 0), id(1, 0), id(2, 0), id(0, 0), id(2, 0), id(3, 0), id(0, n), id(2, n), id(1, n), id(0, n), id(3, n), id(2, n));
	return b.add({ kind: 'mesh', positions, indices }, lk);
}

// ------------------------------------------------------------ filigree helpers ----------------

function railPath(b: Builder, pts: readonly Vec2[], z: number, lk: Look, h = 1.05, spacing = 1.3) {
	const path: Vec3[] = pts.map(([x, y]) => [x, y, z + h]);
	b.tube(path, 0.05, lk, 6);
	b.tube(pts.map(([x, y]): Vec3 => [x, y, z + h * 0.5]), 0.03, lk, 5);
	for (let i = 0; i < pts.length - 1; i++) {
		const [p, q] = [pts[i], pts[i + 1]];
		const count = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / spacing));
		for (let k = 0; k < count; k++) {
			const s = k / count;
			const x = p[0] + (q[0] - p[0]) * s;
			const y = p[1] + (q[1] - p[1]) * s;
			b.beam([x, y, z], [x, y, z + h], 0.07, lk);
		}
	}
}

function arcPts(c: Vec2, r: number, a0: number, a1: number): Vec2[] {
	const n = Math.max(4, Math.ceil((Math.abs(a1 - a0) * r) / 0.9));
	return Array.from({ length: n + 1 }, (_, i): Vec2 => {
		const a = a0 + ((a1 - a0) * i) / n;
		return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
	});
}

function ccw(poly: Vec2[]): Vec2[] {
	const area = poly.reduce((s, p, i) => s + p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1], 0);
	return area < 0 ? [...poly].reverse() : poly;
}

/** Box aligned to the view frame (R, F). */
function obox(b: Builder, r0: number, r1: number, f0: number, f1: number, z0: number, z1: number, lk: Look) {
	return b.prism(ccw([at(r0, f0), at(r1, f0), at(r1, f1), at(r0, f1)]), z0, z1, lk);
}

/** Lofted solid between two CCW rings of equal count (faceted undersides). */
function loft(b: Builder, bot: readonly Vec2[], zb: number, top: readonly Vec2[], zt: number, lk: Look) {
	const n = bot.length;
	const positions = [...bot.flatMap(([x, y]) => [x, y, zb]), ...top.flatMap(([x, y]) => [x, y, zt])];
	const indices: number[] = [];
	for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		indices.push(i, j, n + j, i, n + j, n + i);
	}
	return b.add({ kind: 'mesh', positions, indices }, lk, 0.3);
}

const lerp3 = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];

// ------------------------------------------------------------ the house -----------------------

function build(P: Params): LabScene {
	const b = new Builder();
	const coneZ0 = 4.2;
	const coneR = (z: number) => P.coneR0 - ((P.coneR0 - P.coneR1) * (z - coneZ0)) / (P.coneTop - coneZ0);
	const hw = P.canyonHw;
	const canyonA = (r: number) => Math.asin(Math.min(hw / r, 0.999));
	const leftA = ang([-R[0], -R[1]]);
	const frontA = ang(F);

	// --- slot/body assembly: platform, drum, promenade, core, podium, legs, orb, pods, fin, prow.
	const air = new AirAssembly(GRID);
	air.body({ id: 'quay', look: stone, kind: 'cylinder', segments: 64, slotBox: [-14.5, 14.5, -14.5, 14.5, 0, 0.8] });
	air.body({ id: 'drum', look: dark, kind: 'cylinder', segments: 48, slotBox: [-11.5, 11.5, -11.5, 11.5, 0.8, 3.4] });
	air.body({
		id: 'promenade',
		look: white,
		kind: 'cylinder',
		segments: 64,
		slotBox: [-13.8, 13.8, -13.8, 13.8, 3.4, 4.2],
		support: 'columns',
		supportCount: 2,
		supportLook: white
	});
	air.body({ id: 'core', look: charcoal, kind: 'cylinder', segments: 24, slotBox: [-2.1, 2.1, -2.1, 2.1, 3.4, 28] });

	// Podium inside the atrium, carved into a landing at the canyon mouth.
	const podTop = P.podiumTop + 1.6;
	air.body({
		id: 'podium',
		look: pbDeep,
		slotBox: [-5.6, 5.6, -5.6, 5.6, coneZ0, podTop],
		carveBoxes: [
			[-hw, hw, -5.7, P.canyonDepthY, P.podiumTop, podTop + 0.1],
			[-hw + 0.8, hw - 0.8, -5.7, P.canyonDepthY + 0.8, coneZ0 + 1.0, P.podiumTop - 0.6]
		]
	});
	air.body({ id: 'footL', look: stone, slotBox: [-hw + 0.25, -0.2, -13.1, -12.3, 4.2, 4.35] });
	air.body({ id: 'footR', look: stone, slotBox: [0.2, hw - 0.25, -13.1, -12.3, 4.2, 4.35] });
	for (const id of ['footL', 'footR'])
		air.bridge({ fromId: id, toId: 'podium', kind: 'stair', look: white, widthM: hw - 0.5, zFrom: 4.2, zTo: P.podiumTop });

	// A-portal legs: inclined bodies (tilt) from the left deck and the upper deck to the crown.
	const fL = 2.2;
	const crownZ = 34;
	const legDefs: [string, Vec2, number, Vec2][] = [];
	for (const f of [-fL, fL]) {
		legDefs.push([`legO${f}`, at(-9, f), 13, at(-2.6, f)]);
		legDefs.push([`legI${f}`, at(2.6, f), 16.2, at(0.2, f)]);
	}
	const s = P.legS;
	for (const [id, base, z0, top] of legDefs)
		air.body({
			id,
			look: pb,
			slotBox: [base[0] - s / 2, base[0] + s / 2, base[1] - s / 2, base[1] + s / 2, z0, crownZ],
			yawRad: BEARING,
			tilt: [top[0] - base[0], top[1] - base[1]]
		});

	// Dark observatory orb nested in the crown; white viewing pods sunk into it.
	const orbC = at(-1.6, 0.3);
	const orbZ = 29;
	const sr = P.sphereR;
	air.body({ id: 'orb', look: charcoal, kind: 'sphere', segments: 28, slotBox: [orbC[0] - sr, orbC[0] + sr, orbC[1] - sr, orbC[1] + sr, orbZ - sr, orbZ + sr] });
	const podDefs: [number, number, number, number][] = [
		[4.6, 1.0, 29.7, 31.5],
		[3.6, 0.9, 27.2, 28.8],
		[3.0, 0.75, 31.9, 33.0]
	];
	podDefs.slice(0, P.pods).forEach(([len, hd, z0, z1], i) =>
		air.body({
			id: `pod${i}`,
			look: white,
			slotBox: [orbC[0] - len, orbC[0], orbC[1] - hd + i * 0.4, orbC[1] + hd + i * 0.4, z0, z1],
			insertInto: [{ hostId: 'orb', face: '-x', depthM: 1.5 }]
		})
	);

	// Fin housing behind the carapace, on a dark pier; bridged to the core.
	const finC = at(4.2, -2.6);
	air.body({
		id: 'fin',
		look: white,
		slotBox: [finC[0] - 0.8, finC[0] + 0.8, finC[1] - 1.7, finC[1] + 1.7, 21.5, 30.5],
		yawRad: BEARING,
		support: 'pier',
		supportLook: dark,
		supportRadiusM: 0.35
	});
	air.bridge({ fromId: 'core', toId: 'fin', kind: 'bridge', look: white, railingLook: charcoal, widthM: 1.4, zFrom: 24, zTo: 24 });

	// Upper-left deck under the orb: r1 curved prow (bridged from the core) or broad angular platform.
	const angular = P.deck === 'angular';
	const plat = { c: at(-7.6, 0.3), w: 13.2, d: 7.6, z0: 22.4, z1: 23.0 };
	const platPoly: Vec2[] = [[0.5, -0.5], [0.5, 0.5], [-0.28, 0.5], [-0.5, 0.18], [-0.5, -0.12], [-0.36, -0.5]];
	const platAt = (px: number, py: number): Vec2 => at(-7.6 + px * plat.w, 0.3 - py * plat.d);
	if (angular)
		air.body({
			id: 'platform',
			look: white,
			kind: 'polygon',
			polygon: platPoly,
			yawRad: BEARING,
			slotBox: [plat.c[0] - plat.w / 2, plat.c[0] + plat.w / 2, plat.c[1] - plat.d / 2, plat.c[1] + plat.d / 2, plat.z0, plat.z1]
		});
	else air.body({
		id: 'prow',
		look: white,
		kind: 'polygon',
		polygon: [[0.5, -0.5], [0.5, 0.5], [-0.15, 0.5], [-0.4, 0.35], [-0.5, 0], [-0.4, -0.35], [-0.15, -0.5]],
		slotBox: [P.prowX0, -4.0, -2.6, 3.4, 22, 22.8]
	});
	if (!angular)
	if (!angular) air.bridge({ fromId: 'core', toId: 'prow', kind: 'bridge', look: white, railingLook: charcoal, widthM: 1.8, zFrom: 22.8, zTo: 22.8 });
	air.body({ id: 'perch', look: white, slotBox: [-7.0, -5.0, 9.4, 11.4, 16.0, 16.3], support: 'stilts', supportLook: charcoal, supportCount: 2 });
	air.bridge({ fromId: 'perch', toId: 'prow', kind: 'stair', look: white, widthM: 1.6, zFrom: 16.3, zTo: 22 });
	if (P.filigree) {
		air.body({ id: 'ringDeck', look: white, kind: 'cylinder', segments: 40, slotBox: [-6.5, 6.5, -6.5, 6.5, 19.2, 19.6] });
		air.bridge({ fromId: 'fin', toId: 'core', kind: 'truss', look: white, railingLook: charcoal, widthM: 1.2, zFrom: 27.5, zTo: 27.5 });
	}

	const bounds = air.emit(b);

	// --- massive lathed cone: tall left mass, lower right flank, straight canyon between.
	const split = 0.35;
	const coneBody = (z1: number, span: (r: number) => readonly [number, number]) =>
		lathe(b, { z0: coneZ0, z1, ro0: P.coneR0, ro1: coneR(z1), ri0: P.atriumR, ri1: P.atriumR, span }, pb);
	coneBody(P.coneTop, (r) => [split, (3 * Math.PI) / 2 - canyonA(r)]);
	coneBody(P.rightTop, (r) => [-Math.PI / 2 + canyonA(r), split]);
	// Dark atrium lining.
	lathe(b, { z0: coneZ0, z1: P.coneTop - 0.05, ro0: P.atriumR, ro1: P.atriumR, ri0: P.atriumR - 0.15, ri1: P.atriumR - 0.15, span: (r) => [-Math.PI / 2 + canyonA(r), (3 * Math.PI) / 2 - canyonA(r)] }, dark);
	// Left prow rising past the cone top, with a glazed trapezoid cut.
	const prowTop = 16;
	lathe(b, { z0: P.coneTop, z1: prowTop, ro0: coneR(P.coneTop), ro1: coneR(prowTop), ri0: P.atriumR, ri1: P.atriumR, span: fixedSpan(leftA - 0.75, leftA + 0.65) }, pb);
	const glaze = (z0: number, z1: number, a0: number, a1: number) =>
		lathe(b, { z0, z1, ro0: coneR(z0) + 0.06, ro1: coneR(z1) + 0.06, ri0: coneR(z0) - 0.4, ri1: coneR(z1) - 0.4, span: fixedSpan(a0, a1), n: 8 }, look('glass'));
	glaze(P.coneTop + 0.3, prowTop - 0.5, leftA - 0.35, leftA + 0.1);
	glaze(8.6, 11.0, frontA - 0.25, frontA + 0.12);
	glaze(6.0, 7.0, frontA + 0.35, frontA + 0.9);

	// Canyon balustrade between the two flights.
	b.beam([0, -12.3, 5.2], [0, -5.6, P.podiumTop + 1.0], 0.22, charcoal);

	// --- drum mullions, perimeter piers, promenade railing, red door, buoy.
	for (let i = 0; i < 36; i++) {
		const a = (i / 36) * TAU;
		b.beam([Math.cos(a) * 11.55, Math.sin(a) * 11.55, 0.8], [Math.cos(a) * 11.55, Math.sin(a) * 11.55, 3.4], 0.1, white);
	}
	for (let i = 0; i < 20; i++) {
		const a = (i / 20) * TAU + 0.1;
		b.column(Math.cos(a) * 13.1, Math.sin(a) * 13.1, 0.2, 0.8, 3.4, white, 12);
	}
	const canyonGap = Math.asin(hw / 13.5) + 0.02;
	railPath(b, arcPts([0, 0], 13.6, -Math.PI / 2 + canyonGap, (3 * Math.PI) / 2 - canyonGap), 4.2, charcoal);
	const door = at(0, 11.5);
	b.box(door[0] - 0.9, door[0] + 0.9, door[1] - 0.25, door[1] + 0.25, 0.8, 3.0, red);
	const buoy = at(-6, 13.6);
	b.cone([buoy[0], buoy[1], 0], [buoy[0], buoy[1], 2.2], 1.0, 0.06, red, 20);
	b.sphere([buoy[0], buoy[1], 2.25], 0.18, red, 10);

	// --- golden gallery band over the canyon, on a cantilevered floor, with dark mullions.
	const gR = coneR(P.goldZ0) + 0.45;
	const gA0 = -Math.PI / 2 - (P.goldWrap ?? 0.75);
	const gSpan = fixedSpan(gA0, 0.45);
	lathe(b, { z0: P.goldZ0 - 0.35, z1: P.goldZ0, ro0: gR + 0.6, ro1: gR + 0.6, ri0: P.atriumR - 0.3, ri1: P.atriumR - 0.3, span: gSpan }, white);
	lathe(b, { z0: P.goldZ0, z1: P.goldZ1, ro0: gR + 0.45, ro1: gR + 0.45, ri0: gR, ri1: gR, span: gSpan }, P.goldLook ?? gold);
	for (let a = gA0; a <= 0.45; a += 0.11) {
		const [x, y] = [Math.cos(a) * (gR + 0.5), Math.sin(a) * (gR + 0.5)];
		b.beam([x, y, P.goldZ0], [x, y, P.goldZ1 + 0.3], 0.12, charcoal);
	}
	railPath(b, arcPts([0, 0], gR + 0.5, gA0, 0.45), P.goldZ1, charcoal, 0.6);

	// --- left deck under the A-legs.
	const lz = 13;
	lathe(b, { z0: lz - 0.5, z1: lz, ro0: 10.6, ro1: 10.6, ri0: coneR(lz) - 0.6, ri1: coneR(lz) - 0.6, span: fixedSpan(leftA - 0.6, leftA + 0.6) }, white);
	lathe(b, { z0: lz - 1.3, z1: lz - 0.5, ro0: 9.6, ro1: 10.4, ri0: coneR(lz) - 0.6, ri1: coneR(lz) - 0.6, span: fixedSpan(leftA - 0.55, leftA + 0.55) }, pb);
	railPath(b, arcPts([0, 0], 10.45, leftA - 0.6, leftA + 0.6), lz, charcoal);

	// --- upper observation deck around the core, posts down to the cone top.
	const uz = 15.5;
	lathe(b, { z0: uz, z1: uz + 0.7, ro0: P.upperDeckR, ro1: P.upperDeckR, ri0: 2.1, ri1: 2.1, span: fullSpan }, white);
	railPath(b, arcPts([0, 0], P.upperDeckR - 0.15, 0, TAU), uz + 0.7, charcoal);
	for (let i = 0; i < 12; i++) {
		const a = (i / 12) * TAU;
		const r0 = P.atriumR + 0.6;
		b.column(Math.cos(a) * r0, Math.sin(a) * r0, 0.14, P.coneTop, uz, charcoal, 10);
		if (P.filigree) {
			const r1 = P.upperDeckR - 0.4;
			b.beam([Math.cos(a) * r0, Math.sin(a) * r0, P.coneTop], [Math.cos(a) * r1, Math.sin(a) * r1, uz], 0.12, charcoal);
		}
	}

	// --- leaning carapace shell on a white saucer with a gold window strip.
	const shC = at(5.2, -0.5);
	const shTop = at(1.6, 0.6);
	const lean: Vec2 = [shTop[0] - shC[0], shTop[1] - shC[1]];
	const { shellR0: r0, shellR1: r1, shellT: th, shellZ0: z0, shellZ1: z1 } = P;
	lathe(b, { c: shC, z0, z1, ro0: r0, ro1: r1, ri0: r0 - th, ri1: Math.max(0.3, r1 - th * 0.6), span: fullSpan, top: lean }, pb);
	lathe(b, { c: shC, z0: z0 - 0.9, z1: z0, ro0: r0 + 0.9, ro1: r0 + 0.9, ri0: 0, ri1: 0, span: fullSpan }, white);
	lathe(b, { c: shC, z0: z0 - 1.9, z1: z0 - 0.9, ro0: r0 + 0.3, ro1: r0 + 0.5, ri0: 0, ri1: 0, span: fullSpan }, charcoal);
	lathe(b, { c: shC, z0: z0 - 1.7, z1: z0 - 1.1, ro0: r0 + 0.58, ro1: r0 + 0.58, ri0: r0 + 0.2, ri1: r0 + 0.2, span: fixedSpan(frontA - 1.4, frontA + 0.8) }, gold);
	railPath(b, arcPts(shC, r0 + 0.75, frontA - 1.6, frontA + 1.2), z0, charcoal, 0.9);
	const pz = 0.45;
	const pc: Vec3 = [shC[0] + lean[0] * pz + F[0] * (r0 + (r1 - r0) * pz), shC[1] + lean[1] * pz + F[1] * (r0 + (r1 - r0) * pz), z0 + (z1 - z0) * pz];
	b.porthole(pc, [F[0], F[1], 0.25], 0.4, white, charcoal);
	b.ring([shC[0] + lean[0], shC[1] + lean[1], z1], [lean[0] / (z1 - z0), lean[1] / (z1 - z0), 1], r1 + 0.1, 0.12, white, 28);

	// --- A-portal crossbars and notched crown.
	const legAt = (base: Vec2, bz: number, top: Vec2, z: number): Vec3 => {
		const t = (z - bz) / (crownZ - bz);
		return [base[0] + (top[0] - base[0]) * t, base[1] + (top[1] - base[1]) * t, z];
	};
	for (const f of [-fL, fL]) {
		const o = (z: number) => legAt(at(-9, f), 13, at(-2.6, f), z);
		const i = (z: number) => legAt(at(2.6, f), 16.2, at(0.2, f), z);
		b.beam(o(25.5), i(25.5), s * 0.6, pb);
		b.beam(lerp3(o(19), i(19), 0), lerp3(o(25.5), i(25.5), 0.5), 0.25, charcoal);
		obox(b, -3.6, 1.0, f - s / 2, f + s / 2, crownZ - 0.6, crownZ + 1.0, pb);
	}
	obox(b, -3.6, -2.2, -fL - s / 2, fL + s / 2, crownZ + 1.0, crownZ + 2.2, pb);
	obox(b, -0.4, 1.0, -fL - s / 2, fL + s / 2, crownZ + 1.0, crownZ + 2.2, pb);
	const mast = at(-2.9, 0);
	b.rod([mast[0], mast[1], crownZ + 2.2], [mast[0], mast[1], crownZ + 6.5], 0.09, charcoal);

	// --- pod glazing, fin antennas, prow railing and struts.
	for (let i = 0; i < P.pods; i++) {
		const pb3 = bounds.get(`pod${i}`);
		if (pb3) b.box(pb3[0] - 0.06, pb3[0] + 0.1, pb3[2] + 0.2, pb3[3] - 0.2, pb3[4] + 0.25, pb3[5] - 0.2, charcoal);
	}
	b.sphere([orbC[0], orbC[1], orbZ], sr * 0.4, charcoal, 8);
	b.porthole([orbC[0] + F[0] * sr, orbC[1] + F[1] * sr, orbZ - 0.8], [F[0], F[1], -0.2], 0.6, white, dark);
	if (P.pods > 2) b.ring([orbC[0], orbC[1], orbZ], [0, 0, 1], sr + 0.12, 0.14, white, 32);
	const fin = bounds.get('fin');
	if (fin)
		for (const [dx, h] of [[-0.6, 4.5], [0.5, 7.0]] as const) {
			const [x, y] = [(fin[0] + fin[1]) / 2 + dx, (fin[2] + fin[3]) / 2];
			b.rod([x, y, 30.5], [x, y, 30.5 + h], 0.07, charcoal);
		}
	const prow = bounds.get('prow');
	if (prow) {
		const [x0, x1, y0, y1] = prow;
		const P2 = (px: number, py: number): Vec2 => [(x0 + x1) / 2 + px * (x1 - x0), (y0 + y1) / 2 + py * (y1 - y0)];
		const outline: Vec2[] = [P2(0.5, 0.5), P2(-0.15, 0.5), P2(-0.4, 0.35), P2(-0.5, 0), P2(-0.4, -0.35), P2(-0.15, -0.5), P2(0.5, -0.5)];
		railPath(b, outline, 22.8, charcoal);
		const keel = P2(-0.3, 0);
		b.prism(ccw([P2(0.5, 0.35), P2(-0.1, 0.3), P2(-0.3, 0), P2(-0.1, -0.3), P2(0.5, -0.35)]), 21.4, 22, pb);
		const legFoot = legAt(at(-9, fL), 13, at(-2.6, fL), 17.5);
		b.beam([keel[0], keel[1], 21.5], legFoot, 0.22, charcoal);
	}

	if (angular) {
		// Faceted underside tapering back to the core, angled railing, ties to leg, crown and core.
		const outline = platPoly.map(([px, py]) => platAt(px, py));
		const under = platPoly.map(([px, py]) => platAt(0.5 - (0.5 - px) * 0.6, py * 0.55));
		loft(b, under, plat.z0 - 1.9, outline, plat.z0, pbDeep);
		lathe(b, { z0: plat.z0 - 0.05, z1: plat.z1 + 0.02, ro0: 2.3, ro1: 2.3, ri0: 2.0, ri1: 2.0, span: fullSpan }, charcoal);
		railPath(b, [...outline.slice(1), outline[0]], plat.z1, charcoal, 1.1, 1.1);
		const nose = (py: number, z: number): Vec3 => [...platAt(-0.45, py), z] as Vec3;
		for (const f of [-fL, fL]) b.beam(nose(f / plat.d, plat.z0 - 0.3), legAt(at(-9, f), 13, at(-2.6, f), 17), 0.26, charcoal);
		for (const py of [-0.4, 0.4]) b.rod(nose(py, plat.z1 + 1.1), [...at(-3.4, 0.3 - py * plat.d * 0.6), crownZ - 0.6] as Vec3, 0.06, charcoal);
		const tail = platAt(0.25, 0);
		b.beam([tail[0], tail[1], plat.z0 - 1.7], [0, 0, plat.z0 - 4.5], 0.3, charcoal);
	}

	if (P.filigree) {
		railPath(b, arcPts([0, 0], 6.35, 0, TAU), 19.6, charcoal, 0.9);
		const sp = at(-4.6, 4.2);
		b.spiral([sp[0], sp[1], 16.2], 1.4, (angular ? plat.z0 - 1.9 : 22) - 16.2, 1.25, white, 26);
		for (let i = 0; i < 6; i++) {
			const a = (i / 6) * TAU + 0.3;
			b.beam([Math.cos(a) * 2.1, Math.sin(a) * 2.1, 23], [Math.cos(a) * 6.3, Math.sin(a) * 6.3, 19.6], 0.1, charcoal);
		}
	}

	return {
		id: P.id,
		title: P.title,
		drawables: b.parts,
		camera: { bearing: BEARING, elevation: 0.24, fill: 0.9, zoom: 1.0 },
		focus: b.bounds(0.4)
	};
}

const BASE: Params = {
	id: 'air-th17-r1a',
	title: 'AIR th-17 r1a — balanced harbour cone',
	coneR0: 11.5,
	coneR1: 6.8,
	coneTop: 13.5,
	rightTop: 10.5,
	atriumR: 4.5,
	canyonHw: 3.8,
	podiumTop: 8.0,
	canyonDepthY: -3.2,
	legS: 1.1,
	shellR0: 5.5,
	shellR1: 2.4,
	shellT: 1.2,
	shellZ0: 15,
	shellZ1: 29,
	sphereR: 3.3,
	upperDeckR: 9.5,
	prowX0: -12.5,
	goldZ0: 11.5,
	goldZ1: 13.0,
	pods: 2,
	filigree: false
};

const HEAVY: Params = {
	...BASE,
	id: 'air-th17-r1b',
	title: 'AIR th-17 r1b — heavier mass, deeper canyon',
	coneR0: 12.6,
	coneR1: 7.6,
	coneTop: 14.0,
	rightTop: 11.5,
	atriumR: 4.9,
	canyonHw: 4.3,
	podiumTop: 7.2,
	canyonDepthY: -1.4,
	legS: 1.5,
	shellR0: 6.6,
	shellR1: 3.0,
	shellT: 2.0,
	sphereR: 3.7,
	goldZ0: 11.8,
	goldZ1: 13.6,
	pods: 3
};

const OPEN: Params = {
	...BASE,
	id: 'air-th17-r1c',
	title: 'AIR th-17 r1c — open atrium, deck filigree',
	coneTop: 12.8,
	rightTop: 10.0,
	atriumR: 5.3,
	canyonHw: 3.8,
	legS: 0.95,
	shellR0: 5.0,
	shellR1: 2.2,
	shellT: 1.0,
	shellZ0: 17.5,
	shellZ1: 30,
	upperDeckR: 11.2,
	prowX0: -14.5,
	goldZ0: 11.0,
	goldZ1: 12.4,
	filigree: true
};

/** r2a: r1c with the broad angular platform under the orb, a fuller cone and a wider, brighter band. */
const ANGULAR: Params = {
	...OPEN,
	id: 'air-th17-r2a',
	title: 'AIR th-17 r2a — angular platform under the orb',
	deck: 'angular',
	coneR0: 12.0,
	coneR1: 7.0,
	coneTop: 13.5,
	rightTop: 10.8,
	goldZ0: 11.0,
	goldZ1: 12.9,
	goldWrap: 1.35,
	goldLook: look('yellow'),
	legS: 1.1
};

/** r2b: r1b mass (cone, thick carapace, big orb) + r1c filigree + the angular platform. */
const MONUMENT: Params = {
	...HEAVY,
	id: 'air-th17-r2b',
	title: 'AIR th-17 r2b — monumental mass, open filigree',
	deck: 'angular',
	filigree: true,
	atriumR: 5.4,
	upperDeckR: 11.4,
	shellZ0: 16.8,
	shellZ1: 30,
	goldZ0: 11.6,
	goldZ1: 13.6,
	goldWrap: 1.35,
	goldLook: look('yellow'),
	legS: 1.4
};

export const airScenes: Readonly<Record<string, () => LabScene>> = Object.fromEntries(
	[BASE, HEAVY, OPEN, ANGULAR, MONUMENT].map((p) => [p.id, () => build(p)])
);
