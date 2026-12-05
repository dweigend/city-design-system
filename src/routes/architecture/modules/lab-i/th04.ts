// th-04: jewel miniature. Cream gable house with orange roof, coral tower with periwinkle cone on a
// terrazzo plinth, butter arch and blue solid stair, wrapped left and rear by offset frosted glass frames
// on ribbed olive plinths.
import {
	Build,
	acrylic,
	deg,
	discs,
	extraTones,
	extrude,
	polys,
	rng,
	type LabHouse,
	type V3
} from './kit';

Object.assign(extraTones, {
	cream4: '#efe6d8',
	creamShade: '#ddd2c2',
	roof4: '#f08c55',
	chimney4: '#e08a62',
	coral4: '#e48a72',
	cone4: '#5f7fd6',
	terr4: '#cfcfcc',
	butter4: '#f2d67e',
	stair4: '#4a78d8',
	teal4: '#9fd3c9',
	amber4: '#f2d667',
	pink4: '#efb8ad',
	olive4: '#8a9a4e',
	clear4: '#dbeeee',
	edge4: '#a9bcbb',
	hole4: '#4a3f38',
	chipD: '#4b4b4e',
	chipR: '#c98a7a'
});

export type Th04 = {
	bearing: number;
	elevation: number;
	zoom: number;
	houseW: number;
	houseD: number;
	houseZ: number;
	eave: number;
	pitch: number;
	towerR: number;
	towerH: number;
	frost: string;
	glass: boolean;
	ribs: boolean;
	stair: boolean;
	arch: boolean;
	rear: boolean;
	ribStep: number;
	archX: number;
	rearX: number;
	rearY: number;
	archS: number;
	wild: boolean;
};

export const th04Base: Th04 = {
	bearing: -45,
	elevation: 32,
	zoom: 1,
	houseW: 5,
	houseD: 5.4,
	houseZ: 3.4,
	eave: 4.6,
	pitch: 3.4,
	towerR: 1.35,
	towerH: 5.8,
	frost: '--alpha-frost',
	glass: true,
	ribs: true,
	stair: true,
	arch: true,
	rear: true,
	ribStep: 0.42,
	archX: 1.7,
	rearX: 1.9,
	rearY: 1.4,
	archS: 1,
	wild: false
};

export function buildTh04(p: Th04): LabHouse {
	const b = new Build();
	const W = p.houseW / 2;
	const D = p.houseD / 2;
	const z0 = p.houseZ;
	const H = z0 + p.eave;
	const R = H + p.pitch;
	// ---- Cream house with gable roof, ridge along x (slopes face ±y). ----
	b.box('cream4', [0, 0, 0], [p.houseW, p.houseD, H]);
	extrude(b, 'cream4', [[-D, 0], [D, 0], [0, p.pitch * 0.97]], [-W, 0, H - 0.05], [0, 1, 0], [0, 0, 1], [p.houseW, 0, 0]);
	const ov = 0.25;
	polys(b, 'roof4', [
		[[-W - ov, -D - ov, H - (p.pitch * ov) / D], [W + ov, -D - ov, H - (p.pitch * ov) / D], [W + ov, 0, R], [-W - ov, 0, R]],
		[[W + ov, D + ov, H - (p.pitch * ov) / D], [-W - ov, D + ov, H - (p.pitch * ov) / D], [-W - ov, 0, R], [W + ov, 0, R]]
	]);
	// roof thickness lip
	b.beam('roof4', [-W - ov, -D - ov, H - (p.pitch * ov) / D], [W + ov, -D - ov, H - (p.pitch * ov) / D], 0.02, 0.22);
	// chimney
	b.box('chimney4', [-0.6, -0.9, R - 1.6], [0.7, 0.7, 1.9]);
	b.box('hole4', [-0.6, -0.9, R + 0.3], [0.36, 0.36, 0.02]);
	// windows and balcony on the south face
	b.box('hole4', [-1.3, -D - 0.02, z0 + 2.7], [0.55, 0.05, 0.55]);
	b.box('creamShade', [1.0, -D - 0.02, z0 + 2.2], [0.7, 0.05, 1.6]);
	b.box('creamShade', [1.25, -D - 0.55, z0 + 1.7], [1.5, 1.1, 0.12]);
	b.box('creamShade', [1.25, -D - 1.05, z0 + 1.7], [1.5, 0.1, 0.8]);
	b.box('creamShade', [0.55, -D - 0.55, z0 + 1.7], [0.1, 1.1, 0.8]);
	b.box('creamShade', [1.95, -D - 0.55, z0 + 1.7], [0.1, 1.1, 0.8]);
	// blue base block under the south face
	b.box('stair4', [0.2, -D - 0.6, 0], [2.4, 1.4, z0]);

	// ---- Tower on terrazzo plinth (east). ----
	const tx = W + p.towerR + 0.05;
	const ty = -D + p.towerR + 0.4;
	const ph = z0 + 1.2;
	b.grain.terr4 = { amount: 0.09, cellM: 0.05 };
	b.box('terr4', [tx + 0.2, ty - 0.2, 0], [p.towerR * 2 + 0.5, p.towerR * 2 + 0.5, ph]);
	chips(b, [tx + 0.2, ty - 0.2, 0], p.towerR * 2 + 0.5, ph);
	b.cyl('coral4', [tx, ty, ph], p.towerR, p.towerH, 40);
	cone(b, 'cone4', [tx, ty, ph + p.towerH], p.towerR * 0.55, 1.5);

	// ---- Butter arch portal in front of the plinth, opening south. ----
	if (p.arch) arch(b, [p.archX, -D - 1.0, 0], 2.3 * p.archS, 3.0 * p.archS, 0.5, 1.1);
	// ---- Blue solid stair rising east along the south. ----
	if (p.stair) {
		const n = 8;
		const x0 = -2.4;
		const x1 = 0.9;
		for (let i = 0; i < n; i++) {
			const xa = x0 + ((x1 - x0) * i) / n;
			b.box('stair4', [(xa + x1) / 2, -D - 1.0, 0], [x1 - xa, 1.2, (z0 * (i + 1)) / n]);
		}
	}

	// ---- Offset frosted glass frames on ribbed olive plinths (west and north). ----
	if (p.glass) {
		const f = acrylic(p.frost, 'edge4', 1.2, 0.8);
		const gx0 = -W - 2.2;
		const gx1 = 0.4;
		const gy0 = -D - 0.4;
		const gy1 = D + 1.4;
		const rb = 1.1;
		if (p.ribs) ribs(b, gx0, gx1, gy0, gy1, rb, p.ribStep);
		b.box('teal4', [(gx0 + gx1) / 2, (gy0 + gy1) / 2, rb], [gx1 - gx0, gy1 - gy0, z0 + 1.1 - rb], 0, 'glass', f);
		// pink band and amber bay on the west face
		b.box('pink4', [-W - 0.8, -0.3, z0 + 1.1], [1.6, 3.8, 1.3]);
		b.box('amber4', [-W - 0.9, -0.3, z0 + 2.4], [1.8, 3.8, 2.6], 0, 'glass', acrylic('--alpha-amber', 'edge4', 1.2, 0.8));
		// tall teal glass behind, north-west
		b.box('teal4', [-W - 0.4, D + 0.1, z0 + 1.1], [2.8, 2.2, p.eave + 0.9], 0, 'glass', f);
		if (p.rear) {
			const rx = tx + p.rearX;
			const ry = ty + p.rearY;
			ribs(b, rx - 1.2, rx + 1.2, ry - 1.5, ry + 1.5, 0.8, p.ribStep, 'olive4');
			b.box('teal4', [rx, ry, 0.8], [2.4, 3.0, 3.8], 0, 'glass', f);
			b.box('clear4', [rx, ry, 4.6], [2.4, 3.0, 2.6], 0, 'glass', acrylic('--alpha-clear', 'edge4', 1.2, 0.85));
		}
	}
	if (p.wild) {
		// Wild: a second frosted frame lifts the whole house (glass as plinth, offset frame on top).
		const f = acrylic('--alpha-clear', 'edge4', 1.2, 0.8);
		b.box('clear4', [0, 0, H - 0.4], [p.houseW + 1.4, p.houseD + 1.4, 0.4], 0, 'glass', f);
		b.box('clear4', [W + 0.5, 0, H], [0.2, p.houseD + 1.4, p.pitch * 0.8], 0, 'glass', f);
	}

	return {
		drawables: b.parts,
		title: 'th-04 jewel miniature',
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}

function ribs(b: Build, x0: number, x1: number, y0: number, y1: number, h: number, step: number, tone = 'olive4') {
	b.box(tone, [(x0 + x1) / 2, (y0 + y1) / 2, 0], [x1 - x0 - 0.3, y1 - y0 - 0.3, h]);
	const r = step * 0.45;
	for (let x = x0 + step / 2; x < x1; x += step) b.cyl(tone, [x, y0 + r, 0], r, h, 8);
	for (let y = y0 + step / 2; y < y1; y += step) b.cyl(tone, [x0 + r, y, 0], r, h, 8);
	for (let x = x0 + step / 2; x < x1; x += step) b.cyl(tone, [x, y1 - r, 0], r, h, 8);
	for (let y = y0 + step / 2; y < y1; y += step) b.cyl(tone, [x1 - r, y, 0], r, h, 8);
}

function cone(b: Build, tone: string, [x, y, z]: V3, r: number, h: number, sides = 28) {
	const list: V3[][] = [];
	for (let i = 0; i < sides; i++) {
		const a0 = (i / sides) * Math.PI * 2;
		const a1 = ((i + 1) / sides) * Math.PI * 2;
		list.push([[x + Math.cos(a0) * r, y + Math.sin(a0) * r, z], [x + Math.cos(a1) * r, y + Math.sin(a1) * r, z], [x, y, z + h]]);
	}
	return polys(b, tone, list, 'matte', { creaseAngleRad: deg(40) });
}

/** Arch frame from its bottom centre: opening width w, height h (to crown), frame thickness t, depth d along y. */
function arch(b: Build, [x, y, z]: V3, w: number, h: number, t: number, d: number) {
	const r = w / 2;
	const legH = h - r;
	b.box('butter4', [x, y + r + t / 2, z], [d, t, legH]);
	b.box('butter4', [x, y - r - t / 2, z], [d, t, legH]);
	const n = 14;
	for (let i = 0; i < n; i++) {
		const a0 = (i / n) * Math.PI;
		const a1 = ((i + 1) / n) * Math.PI;
		const pr = (a: number, rr: number): [number, number] => [Math.cos(a) * rr, Math.sin(a) * rr];
		extrude(
			b,
			'butter4',
			[pr(a0, r), pr(a0, r + t), pr(a1, r + t), pr(a1, r)],
			[x - d / 2, y, z + legH],
			[0, -1, 0],
			[0, 0, 1],
			[d, 0, 0]
		);
		Object.assign(b.parts[b.parts.length - 1], { creaseAngleRad: deg(40), stroke: { color: '--lab-butter4', width: 1, opacity: 0 } });
	}
}

function chips(b: Build, [x, y, z]: V3, s: number, h: number) {
	const r = rng(4);
	const dark: { at: V3; n: V3; r: number }[] = [];
	const red: { at: V3; n: V3; r: number }[] = [];
	for (let i = 0; i < 140; i++) {
		const list = r() < 0.7 ? dark : red;
		const rr = 0.025 + r() * 0.035;
		if (r() < 0.5) list.push({ at: [x - s / 2 - 0.01, y - s / 2 + r() * s, z + r() * h], n: [-1, 0, 0], r: rr });
		else list.push({ at: [x - s / 2 + r() * s, y - s / 2 - 0.01, z + r() * h], n: [0, -1, 0], r: rr });
	}
	discs(b, 'chipD', dark, 5);
	discs(b, 'chipR', red, 5);
}
