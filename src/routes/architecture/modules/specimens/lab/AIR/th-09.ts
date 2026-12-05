import type { Vec2, Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabCamera, type LabScene, type Look } from '../../../lab/kit';
import { AirAssembly, type Box3, type SupportKind, type Triple } from './slot-body';

/** AIR th-09: three dense skeleton towers on one 3 × 3 × 3.2 m grid, interlocked across narrow
 * air canyons by sky-bridges, escalators and service pipes. Bodies float, overhang and penetrate. */

const CAMERA: LabCamera = { bearing: -0.68, elevation: 0.52, fill: 0.9, zoom: 1.0 };

const L = {
	ground: look('ground'),
	white: look('white'),
	paper: look('paper'),
	frame: look('milk'),
	glass: look('glass', { finish: 'gloss', opacity: '--alpha-glass' }),
	red: look('red'),
	yellow: look('yellow'),
	blue: look('cobalt'),
	purple: look('purple'),
	green: look('leaf'),
	dark: look('porthole', { edge: false })
} as const;

type Params = Readonly<{
	/** Fill multiplier for secondary bodies (tiers, pods, bays). */
	sec: number;
	/** insertInto depth of pods and bay box. */
	depth: number;
	/** Inward shift of the outer towers (tighter canyons). */
	squeeze: number;
	pipeR: number;
	pipes: number;
	/** Glass infill fill of the Pompidou block (0 = open frame). */
	infill: number;
	support: SupportKind;
	/** Center-front middle tier as an open frame instead of a box. */
	openTier: boolean;
	/** Long continuous routes past the flanks: street, escalator, purple decks, blue corridors. */
	routes?: boolean;
	/** Edge-free lattices so the saturated frames read bright. */
	bright?: boolean;
	/** Reference massing hierarchy: broad Pompidou, slender tall rocket, chunky pipe tower, capsules. */
	hier?: boolean;
}>;

const VARIANTS: Record<string, Params> = {
	r1a: { sec: 1, depth: 1.0, squeeze: 0, pipeR: 0.36, pipes: 4, infill: 0.82, support: 'columns', openTier: false },
	r1b: { sec: 1.12, depth: 1.7, squeeze: 0.7, pipeR: 0.46, pipes: 6, infill: 0.9, support: 'pier', openTier: false },
	r1c: { sec: 0.85, depth: 0.6, squeeze: -0.3, pipeR: 0.28, pipes: 3, infill: 0.6, support: 'stilts', openTier: true },
	r2a: { sec: 1.12, depth: 1.7, squeeze: 0.7, pipeR: 0.46, pipes: 6, infill: 0.9, support: 'pier', openTier: false, routes: true, bright: true },
	r2b: { sec: 1.12, depth: 1.9, squeeze: 0.7, pipeR: 0.46, pipes: 6, infill: 0.88, support: 'pier', openTier: false, routes: true, bright: true, hier: true }
};

const F = (f: number): Triple => [f, f, 1];
const bx = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box3 => [x0, x1, y0, y1, z0, z1];

function dome(b: Builder, cx: number, cy: number, z: number, r: number, lk: Look) {
	const n = 5;
	for (let i = 0; i < n; i++) {
		const [a0, a1] = [(i / n) * (Math.PI / 2), ((i + 1) / n) * (Math.PI / 2)];
		b.cone([cx, cy, z + r * Math.sin(a0)], [cx, cy, z + r * Math.sin(a1)], r * Math.cos(a0), Math.max(0.05, r * Math.cos(a1)), lk, 20);
	}
}

/** Inclined slab from p to q (escalator run) with a covering tube. */
function escalator(b: Builder, p: Vec3, q: Vec3, w: number, lk: Look) {
	const [dx, dy, dz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
	const lh = Math.hypot(dx, dy);
	const len = Math.hypot(dx, dy, dz);
	const prof: Vec2[] = [[-w / 2, -0.45], [w / 2, -0.45], [w / 2, 0], [-w / 2, 0]];
	b.extrude(prof, p, [-dy / lh, dx / lh, 0], [0, 0, 1], [dx / len, dy / len, dz / len], len, lk);
	b.rod([p[0], p[1], p[2] + 0.9], [q[0], q[1], q[2] + 0.9], w / 2 + 0.1, lk, 14);
}

/** Service pipes climbing the -y face, elbowing round the -x corner and back into the wall. */
function pipeWrap(b: Builder, t: Box3, n: number, r: number, lk: Look) {
	const w = t[1] - t[0];
	for (let i = 0; i < n; i++) {
		const x = t[0] + ((i + 1) * w) / (n + 1);
		const off = 0.5 + (i % 2) * (2.2 * r + 0.15);
		const y = t[2] - off;
		const zA = 3 + i * 3.1;
		const xc = t[0] - off;
		const yB = t[2] + 1.2 + i * 1.1;
		const zB = Math.min(t[5] - 1, zA + 6 + (i % 3) * 2);
		b.tube([[x, y, 0], [x, y, zA], [xc, y, zA], [xc, yB, zA], [xc, yB, zB], [t[0] - 0.05, yB, zB]], r, lk, 10);
	}
}

/** Long routes past the flanks, framed out on purpose: the focus is taken before they are added. */
function routes(b: Builder, at: Map<string, Box3>, p: Params, g: Readonly<{ PY: number[]; CF: number[]; CB: number[]; RT: number[]; q: number }>) {
	const air = new AirAssembly({ cellM: [3, 3, 3.2] });
	const deck = (id: string, box: Box3) =>
		air.body({ id, look: L.purple, slotBox: box, support: 'stilts', supportCount: 6, supportRadiusM: 0.12, supportLook: L.purple });
	// Purple decks: along x through the front/back canyon, along y through both side canyons.
	const yc = (g.CF[3] + g.CB[2]) / 2;
	deck('skyX', bx(-34, 34, yc - 1.2, yc + 1.2, 14.4, 14.9));
	deck('skyY1', bx(g.CF[0] - 2.6, g.CF[0] - 0.4, -30, 20, 17.6, 18.1));
	deck('skyY2', bx(g.CB[1] + 0.6, g.RT[0] - 0.2, -30, 20, 26.5, 27));
	air.body({ id: 'street2', look: L.red, slotBox: bx(-36, -19.5, -14.5, -11, 2.6, 3.2), support: 'stilts', supportCount: 8, supportRadiusM: 0.14 });
	const decks = air.emit(b);
	for (const [id, d] of decks) {
		if (!id.startsWith('sky')) continue;
		const alongX = d[1] - d[0] > d[3] - d[2];
		for (const e of alongX ? [d[2] + 0.1, d[3] - 0.1] : [d[0] + 0.1, d[1] - 0.1])
			b.beam(alongX ? [d[0], e, d[5] + 1.0] : [e, d[2], d[5] + 1.0], alongX ? [d[1], e, d[5] + 1.0] : [e, d[3], d[5] + 1.0], 0.1, L.purple);
	}
	// Blue corridors: two pipes from the left flank into the front tower, one from the right flank.
	const r = p.pipeR;
	const cf = at.get('cf0')!;
	b.tube([[-36, -13.2, 5.2], [cf[0] + 1, -13.2, 5.2], [cf[0] + 1, cf[2] - 0.6, 5.2], [cf[0] + 1, cf[2] - 0.6, 12]], r, L.blue, 10);
	b.tube([[-36, -14.3, 6.1], [cf[0] + 2.4, -14.3, 6.1], [cf[0] + 2.4, cf[2] - 1.6, 6.1], [cf[0] + 2.4, cf[2] - 1.6, 14]], r, L.blue, 10);
	const rt = at.get('rtop')!;
	b.tube([[21, -30, 9], [21, rt[2] + 1.2, 9], [rt[1] + 0.1, rt[2] + 1.2, 9]], r, L.blue, 10);
	b.tube([[rt[1] - 0.6, rt[3] + 0.7, 23.2], [34, rt[3] + 0.7, 23.2]], r, L.blue, 10);
}

function th09(p: Params, id: string): LabScene {
	const b = new Builder();
	const air = new AirAssembly({ cellM: [3, 3, 3.2], origin: [-17, -13.5, 0] });
	const s = p.sec;
	const q = p.squeeze;
	const H = p.hier ?? false;
	const lat = (lk: Look): Look => (p.bright ? { ...lk, edge: false } : lk);
	const FW = lat(L.frame);
	const FY = lat(L.yellow);
	const FR = lat(L.red);

	b.box(-18.5, 20, -15, 13.5, -0.4, 0, L.ground);

	// ---- Left Pompidou block: open frame, slabs, glass infill with carved atrium.
	const PX = [(H ? -19.5 : -17) + q, -5 + q];
	const PY = H ? [-9, 10] : [-7, 9];
	air.body({ id: 'pomp', look: FW, kind: 'frame', frameLevels: 6, frameBeamM: 0.38, slotBox: bx(PX[0], PX[1], PY[0], PY[1], 0, 19.2) });
	for (let k = 1; k <= 6; k++)
		air.body({ id: `pslab${k}`, look: L.paper, slotBox: bx(PX[0], PX[1], PY[0], PY[1], k * 3.2 - 0.35, k * 3.2), fill: [0.97, 0.97, 1] });
	air.body({
		id: 'pinfill', look: L.glass, slotBox: bx(PX[0], PX[1], PY[0], PY[1], 0, 18.85), fill: F(p.infill),
		carveBoxes: [bx(PX[0] + 3, PX[0] + 7.5, PY[0] - 1, PY[0] + 4, 6.4, 15.6)]
	});
	air.body({ id: 'pcore', look: L.white, slotBox: bx(PX[0] + 0.6, PX[0] + 3.6, PY[1] - 6, PY[1] - 0.6, 0, 22.4) });
	// Yellow lattice elevator tower, front-left, slimmer than its slot.
	air.body({ id: 'lift', look: FY, kind: 'frame', frameLevels: 7, frameBeamM: 0.28, slotBox: bx(PX[0] - 1, PX[0] + 3, -12, -8, 0, 17), fill: F(0.8 * s) });
	// Red street bridge on piers.
	air.body({ id: 'street', look: L.red, slotBox: bx(-20, -10 + q, -14.5, -11, 2.6, 3.2), support: p.support, supportCount: 4 });

	// ---- Center-back tower: white base with pods, cylinder core, rocket tip, gantry portal.
	const CB = [-2 + q, 7 + q, 2.5 - q, 12 - q];
	air.body({ id: 'cbase', look: L.white, slotBox: bx(CB[0], CB[1], CB[2], CB[3], 0, 24), carveBoxes: [bx(CB[0] - 1, CB[0] + 2, CB[2] - 1, CB[2] + 2.5, 3.2, 9.6)] });
	const cyl = bx(CB[0] + 2, CB[1] - 2, CB[2] + 2.2, CB[3] - 2.2, 0, 33);
	air.body({ id: 'ccyl', look: L.white, kind: 'cylinder', slotBox: cyl });
	air.body({ id: 'tip', look: L.white, kind: 'frustum', topRadiusScale: 0.08, slotBox: bx(cyl[0], cyl[1], cyl[2], cyl[3], 33, H ? 43 : 38.5) });
	for (const [i, face, x0] of [[0, '-x', CB[0] - 4.5], [1, '+x', CB[1]]] as const)
		air.body({
			id: `pod${i}`, look: L.white, kind: H ? 'roundBox' : 'box', cornerRadius: 1.8, slotBox: bx(x0, x0 + 4.5, CB[2] + 2, CB[2] + 7.5, 20, 25), fill: F(s),
			insertInto: [{ hostId: 'cbase', face, depthM: p.depth, clearanceM: 0.1 }]
		});
	const gz = H ? 41 : 37;
	air.body({ id: 'gL', look: FY, kind: 'frame', frameLevels: 5, frameBeamM: 0.3, slotBox: bx(CB[0] + 0.3, CB[0] + 2, CB[3] - 2, CB[3] - 0.3, 24, gz) });
	air.body({ id: 'gR', look: FY, kind: 'frame', frameLevels: 5, frameBeamM: 0.3, slotBox: bx(CB[1] - 2, CB[1] - 0.3, CB[3] - 2, CB[3] - 0.3, 24, gz) });
	air.body({ id: 'gTop', look: FY, kind: 'frame', frameLevels: 1, frameBeamM: 0.28, slotBox: bx(CB[0] + 0.3, CB[1] - 0.3, CB[3] - 2, CB[3] - 0.3, gz, gz + 2) });
	air.body({ id: 'roofbox', look: L.yellow, slotBox: bx(CB[0], CB[0] + 3, CB[2] - 0.5, CB[2] + 2.5, 24, 27), fill: F(s), offset: [-1.2, 0, 0] });

	// ---- Center-front tower: tiers, truss collars, dome.
	const CF = [-1.5 + q, 8.5 + q, -12.5, -0.5 - q];
	const tier = (i: number, z0: number, z1: number, f: number, open = false) =>
		air.body({
			id: `cf${i}`, look: open ? FW : L.white, kind: open ? 'frame' : 'box', frameLevels: 2, frameBeamM: 0.35,
			slotBox: bx(CF[0], CF[1], CF[2], CF[3], z0, z1), fill: F(f * s * (H ? 1.08 : 1)),
			carveBoxes: open ? undefined : [bx(CF[0] - 1, CF[1] + 1, CF[2] - 1, CF[2] + 1.4 * s, z0 + 1, z1 - 0.8)]
		});
	tier(0, 0, 6.4, 0.8);
	tier(1, 6.4, 12.8, 0.92, true);
	tier(2, 12.8, 19.2, 0.88, p.openTier);
	tier(3, 19.2, 25.6, 0.74);
	tier(4, 25.6, 28.8, 0.5);
	air.body({ id: 'collar1', look: FY, kind: 'frame', frameLevels: 1, frameBeamM: 0.24, slotBox: bx(CF[0], CF[1], CF[2], CF[3], 9.6, 11.4), fill: F(1.08) });
	air.body({ id: 'collar2', look: FY, kind: 'frame', frameLevels: 1, frameBeamM: 0.24, slotBox: bx(CF[0], CF[1], CF[2], CF[3], 18.2, 20), fill: F(1.02) });

	// ---- Right tower: base, cylinder shaft, top box, yellow bay, cap.
	const RT = [11 - q, 16.5 - q, -4, 5];
	air.body({ id: 'rbase', look: L.white, kind: H ? 'roundBox' : 'box', cornerRadius: 1.2, slotBox: bx(RT[0], RT[1], RT[2], RT[3], 0, 8), fill: F(0.9), support: 'none' });
	air.body({ id: 'rshaft', look: L.white, kind: 'cylinder', slotBox: bx(RT[0], RT[1], RT[2], RT[3], 8, 19.2), fill: F(0.66 * s) });
	air.body({ id: 'rtop', look: L.white, slotBox: bx(RT[0], RT[1], RT[2], RT[3], 19.2, 26), fill: F(0.92) });
	air.body({ id: 'rcap', look: L.white, kind: 'roundBox', cornerRadius: 0.8, slotBox: bx(RT[0], RT[1], RT[2], RT[3], 26, 30.5), fill: F(0.5) });
	if (H) air.body({ id: 'rcap2', look: L.white, kind: 'roundBox', cornerRadius: 0.6, slotBox: bx(RT[0], RT[1], RT[2], RT[3], 30.5, 33.5), fill: F(0.32) });
	air.body({
		id: 'bay', look: L.yellow, slotBox: bx(RT[0] - 4, RT[0], RT[2] + 1, RT[2] + 4.5, 21.5, 25), fill: F(s),
		insertInto: [{ hostId: 'rtop', face: '-x', depthM: p.depth, clearanceM: 0.1 }]
	});
	// Far-right gantry: yellow lower lattice, red upper portal.
	const fz = H ? 20 : 17;
	air.body({ id: 'fy', look: FY, kind: 'frame', frameLevels: 5, frameBeamM: 0.3, slotBox: bx(17, 19.5, -12, -9, 0, fz), fill: F(0.9 * s) });
	air.body({ id: 'fr', look: FR, kind: 'frame', frameLevels: 3, frameBeamM: 0.32, slotBox: bx(17, 19.5, -12, -9, fz, H ? 32 : 26), fill: F(0.9 * s) });

	// ---- Connectors across the canyons.
	const sky = { kind: 'bridge', look: L.purple, railingLook: L.purple, widthM: 2.2 } as const;
	air.bridge({ ...sky, fromId: 'pomp', toId: 'cf2', zFrom: 14.4, zTo: 14.4 });
	air.bridge({ ...sky, fromId: 'pomp', toId: 'cbase', zFrom: 17.6, zTo: 17.6 });
	air.bridge({ ...sky, fromId: 'cbase', toId: 'rtop', zFrom: 21, zTo: 21 });
	air.bridge({ ...sky, fromId: 'cf1', toId: 'rbase', zFrom: 7, zTo: 7 });
	air.bridge({ kind: 'truss', look: L.yellow, railingLook: L.yellow, widthM: 2.4, heightM: 2.4, fromId: 'cf3', toId: 'cbase', zFrom: 21.4, zTo: 21.4 });
	air.bridge({ kind: 'truss', look: L.yellow, widthM: 2.0, heightM: 2.0, fromId: 'rbase', toId: 'fy', zFrom: 12, zTo: 12 });
	air.bridge({ kind: 'pipe', look: L.blue, widthM: p.pipeR * 2, fromId: 'pomp', toId: 'cf0', zFrom: 4.2, zTo: 4.2 });
	air.bridge({ kind: 'pipe', look: L.blue, widthM: p.pipeR * 2, fromId: 'cf1', toId: 'rbase', zFrom: 9.4, zTo: 9.4 });
	air.bridge({ kind: 'pipe', look: L.blue, widthM: p.pipeR * 2, fromId: 'cbase', toId: 'rtop', zFrom: 23.2, zTo: 23.2 });
	air.bridge({ kind: 'stair', look: L.red, widthM: 1.6, fromId: 'street', toId: 'cf0', zFrom: 3.2, zTo: 6.4 });
	air.autoBridgeAdjacent(4.6, { kind: 'bridge', look: L.purple, railingLook: L.purple, widthM: 1.8, zFrom: 11 });

	const at = air.emit(b);

	// Red diagonal covered escalator across the Pompidou front, from the street bridge to the roof.
	const pf = PY[0] - 1.4;
	if (p.routes) {
		// One continuous diagonal from the street bridge across the whole front to the roof.
		escalator(b, [PX[0] - 1.5, -12.75, 3.2], [PX[1] - 1, pf, 19.2], 1.7, L.red);
		b.box(PX[1] - 2.2, PX[1] + 0.2, pf - 0.9, PY[0] + 0.3, 18.75, 19.2, L.red);
	} else {
		escalator(b, [PX[0] + 1, pf, 3.2], [PX[0] + 6.5, pf, 11.2], 1.4, L.red);
		b.box(PX[0] + 6.5, PX[0] + 8, pf - 0.7, pf + 0.7, 10.75, 11.2, L.red);
		escalator(b, [PX[0] + 8, pf, 11.2], [PX[1] - 0.5, pf, 19.2], 1.4, L.red);
	}
	// Pompidou roof: red boxes and glass dome.
	b.box(PX[0] + 1, PX[0] + 3.2, PY[0] + 4, PY[0] + 5.5, 19.2, 20.8, L.red);
	b.box(PX[0] + 3.6, PX[0] + 5.8, PY[0] + 4, PY[0] + 5.5, 19.2, 20.8, L.red);
	dome(b, PX[0] + 8.5, PY[0] + 10, 19.2, H ? 4.6 : 3.2, L.glass);
	b.box(PX[1] - 3.5, PX[1] - 1, PY[1] - 3.5, PY[1] - 1, 19.2, 20.2, L.green);

	// Center-front: pipe wrap, dome, red lower stair.
	const cf = at.get('cf2')!;
	pipeWrap(b, bx(cf[0], cf[1], cf[2], cf[3], 0, 26), p.pipes + (H ? 1 : 0), p.pipeR, L.blue);
	const t4 = at.get('cf4')!;
	dome(b, (t4[0] + t4[1]) / 2, (t4[2] + t4[3]) / 2, t4[5], 1.8, L.glass);
	const c0 = at.get('cf0')!;
	b.steps([c0[1] + 1.6, c0[2] - 0.2, 0], [0, 1], 4, 3.2, 1.4, 14, L.red, 0.3);

	// Right tower: blue vertical pipe bundle on its front face.
	const rb = at.get('rbase')!;
	for (let i = 0; i < 3; i++) {
		const x = rb[0] + 1 + i * (p.pipeR * 2.4);
		b.tube([[x, rb[2] - 0.6, 0], [x, rb[2] - 0.6, 24], [x, rb[2] + 0.5, 25]], p.pipeR, L.blue, 10);
	}
	// Pods: dark porthole bands.
	for (const i of [0, 1]) {
		const pd = at.get(`pod${i}`)!;
		b.box(pd[0] + 0.4, pd[1] - 0.4, pd[2] - 0.06, pd[2] + 0.02, pd[4] + 1.6, pd[4] + 3, L.dark);
	}

	const focus = b.bounds(0.4);
	if (p.routes) routes(b, at, p, { PY, CF, CB, RT, q });
	return { id, title: 'AIR th-09 skeleton towers', drawables: b.parts, camera: CAMERA, focus };
}

export const airScenes: Readonly<Record<string, () => LabScene>> = Object.fromEntries(
	Object.entries(VARIANTS).map(([v, p]) => [`air-th09-${v}`, () => th09(p, `air-th09-${v}`)])
);
