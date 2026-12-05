// th-12: nesting. A colourful core (salmon block, orange chute, perforated mustard deck, lavender boxes)
// inside a thick clear folded acrylic envelope with an air gap; blue and sage hollow boxes pierce the shell.
import {
	Build,
	acrylic,
	deg,
	discs,
	extraTones,
	hollow,
	rng,
	slab,
	type LabHouse,
	type V3
} from './kit';

Object.assign(extraTones, {
	salmon: '#f0a395',
	salmonDark: '#d98576',
	chute: '#f28a3c',
	mustard: '#e3bc45',
	mustardHole: '#a9842a',
	lavender: '#c7b5e6',
	royal: '#3651cf',
	royalIn: '#20339a',
	sageBox: '#93b48c',
	sageIn: '#6f9268',
	acrylic: '#e4eef0',
	edge: '#aebdc4',
	terraWing: '#e2806e',
	forest: '#4f7b5a',
	poleY: '#d9b75c',
	dark: '#3b3436'
});

export type Th12 = {
	bearing: number;
	elevation: number;
	zoom: number;
	coreW: number;
	coreD: number;
	coreH: number;
	gap: number;
	shellH: number;
	t: number;
	alpha: string;
	edgeW: number;
	shell: boolean;
	legs: boolean;
	folds: boolean;
	deck: boolean;
	piercers: boolean;
	chute: boolean;
	extras: boolean;
	fascia: number;
	pierce: number;
	wild: boolean;
};

export const th12Base: Th12 = {
	bearing: -45,
	elevation: 35,
	zoom: 1,
	coreW: 4.4,
	coreD: 7,
	coreH: 7.8,
	gap: 1.2,
	shellH: 10.2,
	t: 0.32,
	alpha: '--alpha-shell',
	edgeW: 1.4,
	shell: true,
	legs: true,
	folds: true,
	deck: true,
	piercers: true,
	chute: true,
	extras: true,
	fascia: 4.6,
	pierce: 1.2,
	wild: false
};

export function buildTh12(p: Th12): LabHouse {
	const b = new Build();
	const cw = p.coreW / 2;
	const cd = p.coreD / 2;
	const z0 = p.t;
	const H = p.coreH;
	// ---- Core ----
	b.box('salmon', [0, 0, z0], [p.coreW, p.coreD, H]);
	// window and door on the west face
	b.box('dark', [-cw - 0.02, 2.2, z0 + 5.0], [0.06, 0.8, 0.8]);
	b.box('dark', [-cw - 0.02, 0.4, z0], [0.06, 1.0, 2.3]);
	if (p.chute) {
		b.box('dark', [-cw - 0.02, -2.3, z0 + 1.2], [0.06, 1.5, 1.6]);
		b.channel('chute', [-cw, -2.3, z0 + 1.4], [-cw - 3.6, -2.3, z0 + 0.15], 1.7, 0.6, 0.18);
	}
	if (p.deck) deck(b, p, cw, cd, z0 + H);
	// lavender box sliding out to the south through the shell
	b.box('lavender', [-0.3, -cd - 0.4, z0 + H - 0.9], [3.8, 3.4 + (p.shell ? p.gap : 0), 2.4]);
	b.box('royal', [1.6, -cd - 1.6, z0 + H - 0.2], [1.3, 1.3, 1.4]);
	if (p.extras) {
		b.box('lavender', [1.3, 1.2, z0 + H], [2.0, 2.4, 1.5]);
		b.box('mustard', [-0.6, cd + 0.4, z0 + H - 0.6], [1.8, 1.0, 1.8]);
		// terracotta wing to the north and sage wing to the south-east
		slab(b, 'terraWing', [[-cw, cd], [-cw - 2.4, cd + 2.6], [cw - 0.5, cd + 2.6], [cw - 0.5, cd]], z0 + 3, z0 + 3.2);
		b.box('poleY', [-cw - 1.6, cd + 1.8, z0], [0.12, 0.12, 3]);
		b.box('sageBox', [cw - 0.4, -cd + 0.6, z0], [1.8, 2.0, 4.6]);
		slab(b, 'forest', [[cw, -cd - 1.5], [cw + 2.2, -cd - 2.8], [cw + 2.2, -cd]], z0, z0 + 0.06);
		// bollards and a lollipop on the apron
		b.cyl('sageBox', [-cw - 3.2, 1.0, z0], 0.22, 1.3, 14);
		b.cyl('lavender', [-cw - 3.0, 0.5, z0], 0.2, 0.5, 14);
		b.cyl('poleY', [-cw - 3.6, 0.2, z0], 0.07, 0.6, 8);
		b.cyl('sageBox', [-cw - 3.6, 0.2, z0 + 0.55], 0.35, 0.55, 14);
	}
	if (p.piercers) {
		const reach = (p.shell ? p.gap : 0) + p.pierce;
		hollow(b, 'royal', [-cw - reach / 2 + 0.4, 0.3, z0 + 4.7], 2.1, reach + 0.8, 0.22, '-x', 'royalIn');
		hollow(b, 'sageBox', [-cw - reach / 2 + 0.4, -2.3, z0 + 2.9], 1.8, reach + 0.8, 0.2, '-x', 'sageIn');
	}
	if (p.shell) shell(b, p, cw, cd);
	if (p.wild) {
		// Wild: second, smaller acrylic shell nested inside the first around the upper boxes (double nesting).
		const g = acrylic(p.alpha);
		const x0 = -cw - 0.4, x1 = cw + 0.4, y0 = -cd - 0.3, y1 = 1.5, zb = z0 + H - 1.2, zt = z0 + H + 2.4;
		b.box('acrylic', [(x0 + x1) / 2, (y0 + y1) / 2, zt], [x1 - x0, y1 - y0, 0.22], 0, 'glass', g);
		b.box('acrylic', [x0, (y0 + y1) / 2, zb], [0.22, y1 - y0, zt - zb], 0, 'glass', g);
		b.box('acrylic', [(x0 + x1) / 2, y0, zb], [x1 - x0, 0.22, zt - zb], 0, 'glass', g);
	}
	return {
		drawables: b.parts,
		title: 'th-12 acrylic nesting',
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}

function deck(b: Build, p: Th12, cw: number, cd: number, z: number) {
	const x0 = -cw - 0.3;
	const x1 = cw + 0.3;
	const y0 = -cd + 2.2;
	const y1 = cd + 0.6;
	const t = 0.28;
	// holes: three rectangular skylights (y ranges at fixed x ranges)
	const holes: [number, number, number, number][] = [
		[x0 + 0.6, x0 + 1.9, y1 - 2.6, y1 - 1.0],
		[x0 + 0.6, x0 + 1.9, y1 - 4.6, y1 - 3.2],
		[x0 + 2.5, x0 + 3.8, y1 - 2.6, y1 - 1.6]
	];
	// Build the plate as a grid of cells skipping hole cells.
	const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, c) => a - c);
	const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].sort((a, c) => a - c);
	for (let i = 0; i < xs.length - 1; i++)
		for (let j = 0; j < ys.length - 1; j++) {
			const cx = (xs[i] + xs[i + 1]) / 2;
			const cy = (ys[j] + ys[j + 1]) / 2;
			if (holes.some((h) => cx > h[0] && cx < h[1] && cy > h[2] && cy < h[3])) continue;
			b.box('mustard', [cx, cy, z], [xs[i + 1] - xs[i], ys[j + 1] - ys[j], t], 0, 'matte', {
				stroke: { color: '--lab-mustardHole', width: 1, opacity: 0 }
			});
		}
	const dots: { at: V3; n: V3; r: number }[] = [];
	const s = 0.2;
	for (let x = x0 + s / 2; x < x1; x += s)
		for (let y = y0 + s / 2; y < y1; y += s) {
			if (holes.some((h) => x > h[0] - 0.08 && x < h[1] + 0.08 && y > h[2] - 0.08 && y < h[3] + 0.08)) continue;
			dots.push({ at: [x, y, z + t + 0.012], n: [0, 0, 1], r: 0.055 });
		}
	discs(b, 'mustardHole', dots, 6);
	// hole liners (dark inner walls)
	for (const h of holes) b.box('salmonDark', [(h[0] + h[1]) / 2, (h[2] + h[3]) / 2, z - 0.6], [h[1] - h[0], h[3] - h[2], 0.05]);
	void p;
}

function shell(b: Build, p: Th12, cw: number, cd: number) {
	const g = acrylic(p.alpha, 'edge', p.edgeW);
	const t = p.t;
	const X0 = -cw - p.gap;
	const X1 = cw + p.gap;
	const Y0 = -cd - p.gap;
	const Y1 = cd + p.gap;
	const Z = p.shellH;
	// Base plate: folded star footprint, apron reaching to the south-west.
	const base: [number, number][] = [
		[X0 - 3.6, Y0 - 0.6],
		[X0 - 1.0, Y0 - 3.4],
		[X1 + 0.2, Y0 - 1.2],
		[X1 + 2.4, Y0 - 1.6],
		[X1 + 0.6, Y1 - 2.0],
		[X1 + 0.6, Y1],
		[X0 + 1.0, Y1 + 0.6],
		[X0 - 0.3, Y1 - 1.6],
		[X0 - 2.0, Y0 + 3.6]
	];
	slab(b, 'acrylic', base, 0, t, 'glass', g);
	// Walls: full north/east walls, south wall with a notch for the lavender box, west fascia only (cutaway).
	b.box('acrylic', [(X0 + X1) / 2, Y1, 0], [X1 - X0, t, Z], 0, 'glass', g);
	b.box('acrylic', [X1, (Y0 + Y1) / 2, 0], [t, Y1 - Y0, Z], 0, 'glass', g);
	b.box('acrylic', [(X0 + X1) / 2, Y0, 0], [X1 - X0, t, Z - 3.4], 0, 'glass', g);
	b.box('acrylic', [X0, (Y0 + Y1) / 2, Z - p.fascia], [t, Y1 - Y0, p.fascia], 0, 'glass', g);
	b.box('acrylic', [X0, Y1 - 1.2, 0], [t, 2.4, Z - p.fascia], 0, 'glass', g);
	// Roof: stepped flat roof, cantilevered over the west.
	b.box('acrylic', [(X0 + X1) / 2 - 0.8, (Y0 + Y1) / 2 + 0.5, Z], [X1 - X0 + 1.6, Y1 - Y0 - 1, t], 0, 'glass', g);
	b.box('acrylic', [X1 - 1.6, Y1 - 2.2, Z + t], [3.2, 4.4, 1.2], 0, 'glass', g);
	if (p.legs) {
		// Angled ramp leg from the west wall down to the ground, north side.
		b.beam('acrylic', [X0, Y1 - 1.4, 4.2], [X0 - 4.2, Y1 - 1.4, t], 2.6, t, 'glass');
		Object.assign(b.parts[b.parts.length - 1], g);
		b.beam('acrylic', [X0 - 4.2, Y1 - 1.4, t], [X0 - 5.4, Y1 - 1.4, t], 2.6, t, 'glass');
		Object.assign(b.parts[b.parts.length - 1], g);
	}
	if (p.folds) {
		// Folded X plates on the south-east: two crossing diagonals.
		b.beam('acrylic', [X1 + 1.6, Y0 - 0.6, Z - 0.4], [X1 + 1.6, Y0 + 3.2, t + 0.2], 0.3, 2.4, 'glass');
		Object.assign(b.parts[b.parts.length - 1], g);
		b.beam('acrylic', [X1 + 1.6, Y0 - 0.6, t + 2.6], [X1 + 1.6, Y0 + 3.2, Z - 1.8], 0.3, 2.4, 'glass');
		Object.assign(b.parts[b.parts.length - 1], g);
		// pinwheel arm to the north-east
		b.box('acrylic', [X1 + 1.4, Y1 - 1.2, Z - 2.6], [2.8, t, 2.6], 0, 'glass', g);
		b.box('acrylic', [X1 + 1.4, Y1 - 1.2 - 1.3, Z - t], [2.8, 2.6, t], 0, 'glass', g);
	}
	void rng;
}
