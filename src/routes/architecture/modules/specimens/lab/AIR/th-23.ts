import type { Vec2 } from '$lib/core/geometry';
import { Builder, look, type LabCamera, type LabScene } from '../../../lab/kit';
import { AirAssembly, type Box3, type SupportKind, type Triple } from './slot-body';

/** AIR th-23: a slender teal core with a dense ring of bodies around it. Slots stay on one
 * 2.5 × 2.5 × 3 m grid; the bodies inside them shrink, overhang, penetrate the core and float. */

const CAMERA: LabCamera = { bearing: -0.78, elevation: 0.56, fill: 0.9, zoom: 1.0 };

const L = {
	plinth: look('stone', { grain: { amount: 0.08, cellM: 0.3 } }),
	cream: look('cream'),
	teal: look('teal'),
	cap: look('deep'),
	cyan: look('cyan', { edge: false }),
	ochre: look('mustard', { grain: { amount: 0.05, cellM: 0.3 } }),
	timber: look('osb', { grain: { amount: 0.12, cellM: 0.2 } }),
	grey: look('concrete'),
	dark: look('porthole', { edge: false }),
	blue: look('blue'),
	yellow: look('yellow'),
	sage: look('sage'),
	salmon: look('salmon'),
	rose: look('rose'),
	coral: look('coral'),
	water: look('water', { finish: 'gloss' }),
	glass: look('glass', { finish: 'gloss', opacity: '--alpha-glass' }),
	ghost: look('paleblue', { opacity: '--alpha-hull' }),
	wire: look('paleblue'),
	red: look('red'),
	leaf: look('leaf')
} as const;

type Params = Readonly<{
	/** Core slot fill (x, y). */
	core: number;
	/** Fill multiplier for the secondary ring bodies. */
	sec: number;
	/** insertInto depth of the terraces and pavilion. */
	depth: number;
	/** Terrace slab thickness. */
	slabM: number;
	/** Extra terrace slab per group. */
	extra: boolean;
	support: SupportKind;
	/** Ghost void scale. */
	voids: number;
	/** Pulls the ring bodies toward the core (1 = slot positions). */
	cluster?: number;
	/** Terrace topology: short ledges, stepped layers on several faces, or L/U plates. */
	wrap?: 'ledges' | 'layers' | 'plates';
	/** Crisper voids, coral stair and core flights. */
	crisp?: boolean;
}>;

const VARIANTS: Record<string, Params> = {
	r1a: { core: 0.48, sec: 1, depth: 0.9, slabM: 0.6, extra: false, support: 'columns', voids: 1 },
	r1b: { core: 0.53, sec: 1.13, depth: 1.6, slabM: 0.85, extra: true, support: 'pier', voids: 0.9 },
	r1c: { core: 0.44, sec: 0.85, depth: 0.5, slabM: 0.4, extra: false, support: 'stilts', voids: 1.25 },
	r2a: { core: 0.58, sec: 1.13, depth: 1.8, slabM: 0.7, extra: true, support: 'pier', voids: 0.9, cluster: 0.8, wrap: 'layers' },
	r2b: { core: 0.55, sec: 1.1, depth: 2.0, slabM: 0.75, extra: true, support: 'columns', voids: 1.05, cluster: 0.88, wrap: 'plates', crisp: true }
};

type Face4 = '-y' | '+y' | '-x' | '+x';
/** Box in face-local coordinates: u across the face, v outward from the core. */
function faceBox(f: Face4, u0: number, u1: number, v0: number, v1: number, z0: number, z1: number): Box3 {
	if (f === '-y') return [u0, u1, -v1, -v0, z0, z1];
	if (f === '+y') return [u0, u1, v0, v1, z0, z1];
	if (f === '-x') return [-v1, -v0, u0, u1, z0, z1];
	return [v0, v1, u0, u1, z0, z1];
}
const mv = (q: Box3, d: Triple): Box3 => [q[0] + d[0], q[1] + d[0], q[2] + d[1], q[3] + d[1], q[4], q[5]];

const F = (f: number): Triple => [f, f, 1];
const bx = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box3 => [x0, x1, y0, y1, z0, z1];

function th23(p: Params, id: string): LabScene {
	const b = new Builder();
	const air = new AirAssembly({ cellM: [2.5, 2.5, 3.0], origin: [-11.25, -11.25, 1.2] });
	const s = p.sec;
	const c = p.cluster ?? 1;
	const pull = (x: number, y: number): Triple => [(c - 1) * x, (c - 1) * y, 0];
	const oH = pull(-7.5, 2.55);
	const oS = pull(-7.75, -7.25);
	const oM = pull(-6.9, -6.1);
	const oD = pull(6.85, -7);
	const oG = pull(0, -5.4);
	const oV = pull(6.25, 3.25);
	const oB = pull(9.25, 5);

	// Plinth with a sunken courtyard in front of the core foot.
	air.body({ id: 'plinth', look: L.plinth, slotBox: bx(-12, 12, -12, 12, 0, 1.2), carveBoxes: [bx(-6.5, 3.5, -9.5, -2.2, 0.35, 1.3)] });
	// Core: one tall slot, a slender body.
	air.body({ id: 'core', look: L.teal, slot: [3, 6, 3, 6, 0, 11], fill: F(p.core) });

	// Back-left ochre house with stepped balconies and window recesses.
	const hy0 = 2.55 - 2.75 * s + oH[1];
	const hx = -7.5 + oH[0];
	const win: Box3[] = [];
	for (let k = 0; k < 4; k++)
		for (const u of [-2.4, -0.5, 1.4]) win.push(bx(hx + u * s, hx + (u + 0.9) * s, hy0 - 0.5, hy0 + 0.3, 2.4 + k * 3, 3.8 + k * 3));
	air.body({ id: 'house', look: L.ochre, slotBox: mv(bx(-11, -4, -0.2, 5.3, 1.2, 14), oH), fill: F(s), carveBoxes: win });
	// Polychrome stack, front-left, each block with its own fill and offset.
	const stack: [typeof L.blue, number, number][] = [
		[L.grey, 0.86, 0],
		[L.blue, 0.94, 0.25],
		[L.yellow, 1.0, -0.2],
		[L.sage, 0.78, 0],
		[L.salmon, 0.92, 0.2],
		[L.blue, 0.96, -0.15]
	];
	const zs = 1.2;
	const dz = (14 - zs) / stack.length;
	stack.forEach(([lk, f, o], i) =>
		air.body({ id: `stack${i}`, look: lk, slotBox: mv(bx(-10, -5.5, -9.5, -5, zs + i * dz, zs + (i + 1) * dz), oS), fill: F(f * Math.min(s, 1.05)), offset: [o, -o, 0] })
	);
	// Upper cantilevered mustard frame box, open to the front, bridged back into the core.
	air.body({
		id: 'mustard', look: L.ochre, slotBox: mv(bx(-10, -3.8, -8.8, -3.4, 19, 24), oM), fill: F(s),
		carveBoxes: [mv(bx(-9.4, -4.4, -9.5, -3.9, 19.6, 23.4), oM)]
	});
	air.bridge({ fromId: 'mustard', toId: 'core', kind: 'bridge', look: L.rose, railingLook: L.rose, widthM: 1.6, zFrom: 19, zTo: 19 });

	// Sage terraces penetrating the core: three groups.
	const t = p.slabM;
	const terr = (i: string, box: Box3, face: '-y' | '+x' | '-x' | '+y', carve?: Box3[]) =>
		air.body({ id: `ter${i}`, look: L.sage, slotBox: box, carveBoxes: carve, insertInto: [{ hostId: 'core', face, depthM: p.depth, clearanceM: 0.08 }] });
	const tops: [id: string, face: Face4][] = [];
	if (p.wrap === 'layers') {
		// Broad origami layers on three faces at low, mid and upper heights, stepping back as they rise.
		const groups: [z: number, f: Face4, w: number, l: number, n: number][] = [
			[3.4, '-y', 12, 8, 3], [4.6, '-x', 11, 7, 2], [7.8, '+x', 10, 6.5, 3], [14.2, '-y', 11, 7.5, 2],
			[15.8, '-x', 10, 6.5, 3], [19.8, '+x', 10, 7, 2], [21.8, '-y', 9, 6.5, 2], [25.6, '-x', 8, 5.5, 2]
		];
		groups.forEach(([z, f, w, l, n], g) => {
			for (let k = 0; k < n; k++) {
				const u = (k % 2 ? 0.6 : -0.6) * (g % 2 ? 1 : -1);
				terr(`L${g}-${k}`, faceBox(f, -w / 2 + 0.8 * k + u, w / 2 - 0.8 * k + u, 0, l - 1.4 * k, z + k * t, z + (k + 1) * t), f);
			}
			tops.push([`terL${g}-${n - 1}`, f]);
		});
	} else if (p.wrap === 'plates') {
		// Bold interlocking L and U plates from four faces, each with a carved courtyard and an under-step.
		const tp = Math.max(t, 0.7);
		const plates: [z: number, f: Face4, shape: 'U' | 'L', w: number, l: number][] = [
			[4.4, '-y', 'U', 13, 8.5], [7.6, '-x', 'L', 11, 7.5], [10.6, '+x', 'U', 10, 7], [15.2, '-y', 'L', 11, 8],
			[18.4, '-x', 'U', 10, 7], [21.6, '+x', 'L', 10, 7.5], [25, '+y', 'U', 9, 6]
		];
		plates.forEach(([z, f, shape, w, l], g) => {
			const court = shape === 'U' ? faceBox(f, -w / 2 + 2.4, w / 2 - 2.4, 3, l + 1, z - 0.1, z + tp + 0.1) : faceBox(f, 0.6, w / 2 + 1, l * 0.5, l + 1, z - 0.1, z + tp + 0.1);
			terr(`P${g}`, faceBox(f, -w / 2, w / 2, 0, l, z, z + tp), f, [court]);
			terr(`P${g}u`, faceBox(f, -w / 2 + 1.2, w / 2 - 1.2, 0, l - 1.4, z - tp * 0.6, z), f);
			tops.push([`terP${g}`, f]);
		});
	} else {
	terr('1', bx(-6.5 * s, 1.5, -7, -2, 5, 5 + t), '-y');
	terr('2', bx(-4.5 * s, 3.5, -6, -2, 7.2, 7.2 + t), '-y');
	terr('3', bx(2, 7 * s, -3.5, 3, 9.4 - t, 9.4 + 0.3), '+x');
	if (p.extra) terr('3b', bx(-7 * s, -2, -2.5, 3.5, 6.2, 6.2 + t), '-x');
	terr('4', bx(-1.5, 3.5, 2, 7 * s, 16, 16 + t * 1.5), '+y');
	terr('5', bx(-7 * s, -2, -3, 2.5, 17.2, 18), '-x');
	terr('6', bx(2, 7.5 * s, -4, 1.5, 21, 24), '+x');
	terr('7', bx(-1.5, 3, -6.5 * s, -2, 21.6, 21.6 + t), '-y');
	if (p.extra) terr('8', bx(-6 * s, -2, 1, 5.5, 26, 26 + t * 1.5), '-x');
	}

	// Front-right: pool deck on columns, glass pavilion cantilevered into the core.
	air.body({
		id: 'deck', look: L.cream, slotBox: mv(bx(2.2, 11.5, -11.5, -2.5, 4.5, 5.5), oD), fill: F(s), support: p.support, supportLook: L.grey,
		carveBoxes: [mv(bx(6.8, 9.8, -10, -7, 4.9, 5.6), oD)]
	});
	air.body({
		id: 'glass', look: L.glass, slotBox: mv(bx(3, 9.5, -8, -2.8, 8, 12.2), oG), fill: F(s),
		insertInto: [{ hostId: 'core', face: '+x', depthM: p.depth * 0.7, clearanceM: 0.06 }]
	});
	// Ghost voids above.
	const v = p.voids;
	const cr = p.crisp ?? false;
	air.body({ id: 'void1', look: L.wire, kind: 'frame', frameLevels: cr ? 2 : 1, frameBeamM: cr ? 0.22 : 0.12, slotBox: mv(bx(4, 4 + 4.5 * v, 1, 1 + 4.5 * v, 18, 18 + 4.5 * v), oV) });
	air.body({ id: 'void2', look: L.ghost, slotBox: mv(bx(5, 5 + 4 * v, 3.5, 3.5 + 4 * v, 23, 28 * v + (1 - v) * 23 + 0.5), oV) });
	if (cr) air.body({ id: 'void2f', look: L.wire, kind: 'frame', frameLevels: 1, frameBeamM: 0.2, slotBox: mv(bx(5, 5 + 4 * v, 3.5, 3.5 + 4 * v, 23, 28 * v + (1 - v) * 23 + 0.5), oV), fill: [1.04, 1.04, 1] });
	air.body({ id: 'void3', look: L.ghost, slotBox: mv(bx(3, 9, -6, -1, 13.6, 14.6), oG), fill: F(v) });
	// Small red-capped block back-right.
	air.body({ id: 'shed', look: L.grey, slotBox: mv(bx(7.5, 11, 3, 7, 1.2, 4.6), oB), fill: F(s) });
	air.body({ id: 'shedcap', look: L.red, slotBox: mv(bx(7.5, 11, 3, 7, 4.6, 5.6), oB), fill: [0.75 * s, 0.6 * s, 1] });

	const at = air.emit(b);
	const core = at.get('core')!;

	// Core glow strips and cap.
	const [cx0, cx1, cy0, cy1] = core;
	for (const x of [cx0 + 0.6, cx1 - 0.6]) b.box(x - 0.18, x + 0.18, cy0 - 0.08, cy0 + 0.02, 1.6, 33.4, L.cyan);
	for (const y of [cy0 + 0.6, cy1 - 0.6]) b.box(cx0 - 0.08, cx0 + 0.02, y - 0.18, y + 0.18, 1.6, 33.4, L.cyan);
	b.box(cx0 - 0.3, cx1 + 0.3, cy0 - 0.3, cy1 + 0.3, 34.2, 35.4, L.cap);

	// House: gable roof, chimney, stepped balconies on the -x face.
	const h = at.get('house')!;
	const ridge = (h[2] + h[3]) / 2;
	const gable: Vec2[] = [[h[2] - 0.5, 0], [h[3] + 0.5, 0], [ridge, 3.6]];
	b.extrude(gable, [h[0] - 0.4, 0, h[5]], [0, 1, 0], [0, 0, 1], [1, 0, 0], h[1] - h[0] + 0.8, L.timber);
	b.box(h[0] + 1.2, h[0] + 2, ridge + 0.5, ridge + 1.3, h[5] + 1.5, h[5] + 4.2, L.grey);
	for (let k = 0; k < 4; k++) b.box(h[0] - 1.4 + k * 0.25, h[0], h[2] + 0.6, h[3] - 0.6, 2.4 + k * 3, 2.75 + k * 3, L.grey);
	for (const w of [h[2] + 1.2, h[3] - 1.6]) for (let k = 0; k < 4; k++) b.box(h[0] - 0.05, h[0] + 0.02, w, w + 0.8, 2.6 + k * 3, 3.9 + k * 3, L.dark);

	// Stepped octagonal basin on the stack and the waterfall from the mustard box.
	const st = at.get(`stack${stack.length - 1}`)!;
	const [bxC, byC] = [(st[0] + st[1]) / 2, (st[2] + st[3]) / 2];
	const oct = (r: number): Vec2[] => Array.from({ length: 8 }, (_, i): Vec2 => [bxC + Math.cos((i + 0.5) * (Math.PI / 4)) * r, byC + Math.sin((i + 0.5) * (Math.PI / 4)) * r]);
	b.prism(oct(2.6 * Math.min(s, 1.05)), 14, 14.5, L.cream);
	b.prism(oct(3.1 * Math.min(s, 1.05)), 14.5, 15.2, L.cream);
	b.prism(oct(3.5 * Math.min(s, 1.05)), 15.2, 16, L.cream);
	b.prism(oct(3.0 * Math.min(s, 1.05)), 15.6, 16.05, L.water);
	const m = at.get('mustard')!;
	const wx = (m[0] + m[1]) / 2;
	b.box(wx - 0.6, wx + 0.6, byC - 0.25, byC + 0.25, 16, m[4], L.water);

	// Pool water, coral spiral stair beside the deck.
	const d = at.get('deck')!;
	b.box(...mv(bx(6.9, 9.7, -9.9, -7.1, 4.9, 5.35), oD), L.water);
	if (cr) b.spiral([d[1] + 1.4, d[3] - 1.6, 1.2], 2.2, 14, 2.2, L.coral, 34);
	else b.spiral([d[1] + 1.6, d[3] - 1, 1.2], 1.5, 11 - 1.2, 1.6, L.coral, 22);

	// Planters on the outer edge of each terrace top.
	for (const [tid, f] of tops) {
		const q = at.get(tid);
		if (!q) continue;
		const z = q[5];
		const strip: Record<Face4, Box3> = {
			'-y': [q[0] + 0.5, q[1] - 0.5, q[2] + 0.3, q[2] + 1.1, z, z + 0.55],
			'+y': [q[0] + 0.5, q[1] - 0.5, q[3] - 1.1, q[3] - 0.3, z, z + 0.55],
			'-x': [q[0] + 0.3, q[0] + 1.1, q[2] + 0.5, q[3] - 0.5, z, z + 0.55],
			'+x': [q[1] - 1.1, q[1] - 0.3, q[2] + 0.5, q[3] - 0.5, z, z + 0.55]
		};
		b.box(...strip[f], L.leaf);
	}

	// Salmon cantilevered stairs spiralling tight around the core.
	const sw = cr ? 1.4 : 1.1;
	const g = 0.35 + sw;
	const flights: [x: number, y: number, z: number, dir: Vec2][] = [
		[cx0, cy0 - g, 10.2, [1, 0]],
		[cx1 + g, cy0, 13.2, [0, 1]],
		[cx1, cy1 + g, 18.2, [-1, 0]],
		[cx0 - g, cy1, 24.2, [0, -1]],
		[cx0, cy0 - g, 27.2, [1, 0]]
	];
	for (const [x, y, z, dir] of flights) b.steps([x, y, z], dir, cx1 - cx0, 3, sw, 12, L.salmon, cr ? 0.45 : 0.3);

	// Sunken courtyard maze walls and steps at the core foot.
	const walls: Box3[] = [
		bx(-6.3, -3.2, -9.3, -9.0, 0.35, 2.4),
		bx(-3.5, -3.2, -9.3, -6.2, 0.35, 2.4),
		bx(-1.5, 3.3, -6.6, -6.3, 0.35, 2.2),
		bx(1.0, 1.3, -9.3, -6.6, 0.35, 2.2),
		bx(-6.3, -4.2, -4.6, -4.3, 0.35, 2.0),
		bx(-4.5, -4.2, -4.6, -2.4, 0.35, 2.0)
	];
	for (const w of walls) b.box(...w, L.cream);
	b.steps([-6.4, -9.6, 0.35], [0, 1], 2.4, 0.85, 1.4, 5, L.cream, 0.2, true);

	return { id, title: 'AIR th-23 core ring', drawables: b.parts, camera: CAMERA, focus: b.bounds(0.4) };
}

export const airScenes: Readonly<Record<string, () => LabScene>> = Object.fromEntries(
	Object.entries(VARIANTS).map(([v, p]) => [`air-th23-${v}`, () => th23(p, `air-th23-${v}`)])
);
