// th-27: compact gable house wrapped in one continuous sky-blue → coral gradient over walls and roof,
// striped plinth, timber-lined window, terrazzo corner wrap, curved perforated silver screen.
import {
	Build,
	add,
	bands,
	clip,
	deg,
	discs,
	extraTones,
	gradient,
	polys,
	quad,
	rng,
	type LabHouse,
	type Poly,
	type V3
} from './kit';

Object.assign(extraTones, {
	tStripeB: '#86b2de',
	tStripeW: '#f3f5f7',
	tWood: '#d7a46c',
	tWoodDark: '#b98450',
	tDoor: '#ee6a32',
	tTerr: '#eeedea',
	tChipG: '#8d8f94',
	tChipP: '#e0a0a8',
	tChipD: '#3d3f45',
	tChipB: '#7fa0cf',
	tSilver: '#c3c6ca',
	tHole: '#5b5f66'
});

export type Th27 = {
	bearing: number;
	elevation: number;
	zoom: number;
	w: number;
	d: number;
	eave: number;
	pitch: number;
	n: number;
	dir: V3;
	stops: readonly string[];
	plinth: boolean;
	window: boolean;
	door: boolean;
	terrazzo: boolean;
	screen: boolean;
	screenH: number;
	screenR: number;
	screenX: number;
	screenZ: number;
	screenGap: number;
	dotR: number;
	dotStep: number;
	faceSoft: number;
	winS: number;
	wild: boolean;
};

export const th27Base: Th27 = {
	bearing: -45,
	elevation: 32,
	zoom: 1,
	w: 6,
	d: 6,
	eave: 6.4,
	pitch: 3.2,
	n: 48,
	dir: [1, 0.1, -0.5],
	stops: ['#4a7de8', '#5f82e6', '#9a86dc', '#e28ec4', '#f19aa6', '#f5a586'],
	plinth: true,
	window: true,
	door: true,
	terrazzo: true,
	screen: true,
	screenH: 5.0,
	screenR: 1.4,
	screenX: 2.9,
	screenZ: 0.8,
	screenGap: 0.55,
	dotR: 0.09,
	dotStep: 0.3,
	faceSoft: 0,
	winS: 1,
	wild: false
};

let gid = 0;

export function buildTh27(p: Th27): LabHouse {
	const b = new Build();
	const W = p.w / 2;
	const D = p.d / 2;
	const H = p.eave;
	const R = H + p.pitch;

	// ---- Shell faces (counter-clockwise from outside). Ridge along x; gables on ±x. ----
	const gableW: Poly = [
		[-W, D, 0],
		[-W, -D, 0],
		[-W, -D, H],
		[-W, 0, R],
		[-W, D, H]
	];
	const gableE: Poly = [
		[W, -D, 0],
		[W, D, 0],
		[W, D, H],
		[W, 0, R],
		[W, -D, H]
	];
	const faces: Poly[] = [];
	// Window hole on the west gable, upper left (toward +y).
	const ws = p.winS;
	const win = { y0: 1.45 - 0.9 * ws, y1: 1.45 + 0.9 * ws, z0: 4.3 - 0.9 * ws, z1: 4.3 + 0.9 * ws };
	if (p.window) {
		const below = clip(gableW, [0, 0, 1], win.z0, false);
		const above = clip(gableW, [0, 0, 1], win.z1, true);
		const band = clip(clip(gableW, [0, 0, 1], win.z0, true), [0, 0, 1], win.z1, false);
		faces.push(below, above, clip(band, [0, 1, 0], win.y1, true), clip(band, [0, 1, 0], win.y0, false));
	} else faces.push(gableW);
	faces.push(gableE);
	faces.push(quad([-W, -D, 0], [2 * W, 0, 0], [0, 0, H])); // south wall (-y)
	faces.push(quad([W, D, 0], [-2 * W, 0, 0], [0, 0, H])); // north wall
	faces.push([[-W, -D, H], [W, -D, H], [W, 0, R], [-W, 0, R]]); // south roof
	faces.push([[W, D, H], [-W, D, H], [-W, 0, R], [W, 0, R]]); // north roof
	faces.push([[-W, -D, 0.001], [-W, D, 0.001], [W, D, 0.001], [W, -D, 0.001]]);
	const tones = gradient(`g27_${gid++}_`, p.stops, p.n);
	const soft = p.faceSoft;
	bands(b, faces, p.dir, tones, soft ? { faces: { top: 0.05 * soft, lit: 0.04 * soft, shadow: -0.05 * soft } } : {});

	if (p.window) {
		const t = 0.06;
		const dep = 0.75;
		const x0 = -W;
		const cy = (win.y0 + win.y1) / 2;
		const wy = win.y1 - win.y0;
		const hz = win.z1 - win.z0;
		b.box('tWood', [x0 + dep / 2, cy, win.z0 - t], [dep, wy, t]); // sill
		b.box('tWoodDark', [x0 + dep / 2, cy, win.z1], [dep, wy, t]); // lintel
		b.box('tWoodDark', [x0 + dep / 2, win.y0 - t / 2, win.z0], [dep, t, hz]);
		b.box('tWood', [x0 + dep / 2, win.y1 + t / 2, win.z0], [dep, t, hz]);
		b.box('tWood', [x0 + dep, cy, win.z0], [t, wy, hz]);
		b.grain.tWood = { amount: 0.05, cellM: 0.05 };
	}
	if (p.door) b.box('tDoor', [-W - 0.03, -D + 1.55, 0], [0.08, 1.15, 2.5]);

	if (p.terrazzo) terrazzoWrap(b, W, D, p.wild);
	if (p.screen) screen(b, p, W, D);
	if (p.plinth) plinth(b, W + 1.6, D + 1.6);
	if (p.wild) {
		// Wild: the gradient wraps a second, smaller twin offset on the plinth (gradient as a field).
		const s = 0.45;
		const o: V3 = [W + 2.6, D - 0.4, 0];
		const twin = faces.slice(1).map((f) => f.map((q) => [o[0] + q[0] * s, o[1] + q[1] * s, q[2] * s] as V3));
		twin.push(gableW.map((q) => [o[0] + q[0] * s, o[1] + q[1] * s, q[2] * s] as V3));
		bands(b, twin, p.dir, tones);
	}

	return {
		drawables: b.parts,
		title: 'th-27 gradient gable',
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}

function terrazzoWrap(b: Build, W: number, D: number, wild: boolean) {
	const z0 = 3.15;
	const h = 1.95;
	const t = 0.1;
	b.grain.tTerr = { amount: 0.06, cellM: 0.04 };
	b.box('tTerr', [-W - t / 2, -D + 1.15 - t, z0], [t, 2.3, h]); // west part
	b.box('tTerr', [-W + 0.85 - t, -D - t / 2, z0], [1.7 + 0.0, t, h]); // south part
	const r = rng(27);
	const chips: Record<string, { at: V3; n: V3; r: number }[]> = { tChipG: [], tChipP: [], tChipD: [], tChipB: [] };
	const keys = Object.keys(chips);
	for (let i = 0; i < (wild ? 260 : 170); i++) {
		const k = keys[Math.floor(r() * keys.length)];
		const rr = 0.03 + r() * 0.05;
		if (r() < 0.55) chips[k].push({ at: [-W - t - 0.012, -D - t + r() * 2.3, z0 + 0.06 + r() * (h - 0.12)], n: [-1, 0, 0], r: rr });
		else chips[k].push({ at: [-W - t + r() * 1.7, -D - t - 0.012, z0 + 0.06 + r() * (h - 0.12)], n: [0, -1, 0], r: rr });
	}
	for (const k of keys) discs(b, k, chips[k], 5);
}

/** Curved perforated sheet hovering off the south wall and wrapping the south-east corner. */
function screen(b: Build, p: Th27, W: number, D: number) {
	const g = p.screenGap;
	const rad = p.screenR;
	const ys = -D - g;
	const xs = W + g;
	const x0 = W - p.screenX;
	const cx = W - rad + g;
	const cy = -D + rad - g;
	const L1 = cx - x0;
	const La = (Math.PI / 2) * rad;
	const L2 = 2.2;
	const L = L1 + La + L2;
	const at = (s: number): { p: [number, number]; n: [number, number] } => {
		if (s <= L1) return { p: [x0 + s, ys], n: [0, -1] };
		if (s <= L1 + La) {
			const a = -Math.PI / 2 + (s - L1) / rad;
			return { p: [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad], n: [Math.cos(a), Math.sin(a)] };
		}
		return { p: [xs, cy + (s - L1 - La)], n: [1, 0] };
	};
	const z0 = p.screenZ;
	const Hs = p.screenH;
	const rb = Math.min(2.4, Hs * 0.5);
	const rt = 0.35;
	// Mask in (s, v): rounded bottom-left corner of radius rb, top-left radius rt; right end runs out of sight.
	const range = (s: number): [number, number] => {
		let lo = 0;
		let hi = Hs;
		if (s < rb) lo = rb - Math.sqrt(Math.max(0, rb * rb - (rb - s) ** 2));
		if (s < rt) hi = Hs - rt + Math.sqrt(Math.max(0, rt * rt - (rt - s) ** 2));
		return [lo, hi];
	};
	const step = 0.1;
	const cols: Poly[] = [];
	const back: Poly[] = [];
	for (let s = 0; s < L - 1e-6; s += step) {
		const s1 = Math.min(L, s + step);
		const [a0, a1] = range(s);
		const [b0, b1] = range(s1);
		const A = at(s).p;
		const B = at(s1).p;
		const poly: Poly = [
			[A[0], A[1], z0 + a0],
			[B[0], B[1], z0 + b0],
			[B[0], B[1], z0 + b1],
			[A[0], A[1], z0 + a1]
		];
		cols.push(poly);
		back.push([...poly].reverse());
	}
	polys(b, 'tSilver', [...cols, ...back], 'gloss', { strokeSegments: [], stroke: { color: '--lab-tHole', width: 1, opacity: 0 } });
	const dots: { at: V3; n: V3; r: number }[] = [];
	const ds = p.dotStep;
	let row = 0;
	for (let v = ds * 0.6; v < Hs - ds * 0.4; v += ds * 0.866, row++)
		for (let s = ds * 0.5 + (row % 2) * ds * 0.5; s < L; s += ds) {
			const [lo, hi] = range(s);
			if (v < lo + ds * 0.4 || v > hi - ds * 0.4) continue;
			const { p: q, n } = at(s);
			dots.push({ at: [q[0] + n[0] * 0.015, q[1] + n[1] * 0.015, z0 + v], n: [n[0], n[1], 0], r: p.dotR });
		}
	discs(b, 'tHole', dots, 8);
	// Two slim brackets to the wall.
	for (const zz of [z0 + Hs * 0.3, z0 + Hs * 0.75]) b.box('tSilver', [x0 + 1.2, -D - g / 2, zz], [0.08, g, 0.08]);
}

function plinth(b: Build, W: number, D: number) {
	const n = 7;
	const h = 0.11;
	for (let i = 0; i < n; i++) b.box(i % 2 ? 'tStripeW' : 'tStripeB', [0, 0, -h * (n - i)], [2 * W, 2 * D, h]);
	b.box('tStripeB', [0, 0, -0.005], [2 * W - 0.5, 2 * D - 0.5, 0.012]);
	b.box('tStripeW', [0, 0, 0], [2 * W - 0.9, 2 * D - 0.9, 0.012]);
}
