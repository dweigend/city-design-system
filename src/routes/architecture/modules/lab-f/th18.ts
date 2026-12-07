// th-18: material-contrast cluster. Navy porthole tower with a mint tank and mustard wedge stair,
// concrete hall with twin sky-blue gables, cork box on a diagonal strut over a layered terrace,
// striped louver frame and a weathered metal trough.
import { Build, deg, extrude, rod, type LabHouse, type Tone, type V3 } from './kit';

export type Th18 = {
	bearing: number;
	elevation: number;
	zoom: number;
	towerH: number;
	hallH: number;
	gables: number;
	gableH: number;
	corkZ: number;
	corkOver: number;
	stripes: number;
	stair: boolean;
	tank: boolean;
	portholes: boolean;
	windows: boolean;
	pipes: boolean;
	strut: boolean;
	terrace: boolean;
	pergola: boolean;
	trough: boolean;
	crowSteps: boolean;
	wild: boolean;
	steps: number;
	grain: number;
	strutFront: boolean;
	troughX: number;
	caps: boolean;
};

export const th18Base: Th18 = {
	bearing: 58,
	elevation: 33,
	zoom: 1,
	towerH: 14,
	hallH: 8,
	gables: 2,
	gableH: 3,
	corkZ: 6,
	corkOver: 2,
	stripes: 13,
	stair: true,
	tank: true,
	portholes: true,
	windows: true,
	pipes: true,
	strut: true,
	terrace: true,
	pergola: true,
	trough: true,
	crowSteps: true,
	wild: false,
	steps: 4,
	grain: 0,
	strutFront: false,
	troughX: -4,
	caps: false
};

function mm(
	b: Build,
	tone: Tone,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number
) {
	b.box(tone, [(x0 + x1) / 2, (y0 + y1) / 2, z0], [x1 - x0, y1 - y0, z1 - z0]);
}

function circle(r: number, n = 16): [number, number][] {
	return Array.from({ length: n }, (_, i) => {
		const a = (i / n) * Math.PI * 2;
		return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
	});
}

/** Window grid of panes on a face: frame tone over a dark pane panel. */
function paneGrid(
	b: Build,
	face: '+x' | '-y',
	at: number,
	u0: number,
	u1: number,
	z0: number,
	z1: number,
	cols: number,
	rows: number
) {
	const t = 0.1;
	if (face === '+x') {
		b.box('pane', [at + 0.03, (u0 + u1) / 2, z0], [0.06, u1 - u0, z1 - z0]);
		for (let i = 0; i <= cols; i++)
			b.box('white', [at + 0.08, u0 + ((u1 - u0) * i) / cols, z0], [0.08, t, z1 - z0]);
		for (let j = 0; j <= rows; j++)
			b.box(
				'white',
				[at + 0.08, (u0 + u1) / 2, z0 + ((z1 - z0) * j) / rows - t / 2],
				[0.08, u1 - u0, t]
			);
	} else {
		b.box('pane', [(u0 + u1) / 2, at - 0.03, z0], [u1 - u0, 0.06, z1 - z0]);
		for (let i = 0; i <= cols; i++)
			b.box('white', [u0 + ((u1 - u0) * i) / cols, at - 0.08, z0], [t, 0.08, z1 - z0]);
		for (let j = 0; j <= rows; j++)
			b.box(
				'white',
				[(u0 + u1) / 2, at - 0.08, z0 + ((z1 - z0) * j) / rows - t / 2],
				[u1 - u0, 0.08, t]
			);
	}
}

function tower(b: Build, p: Th18) {
	const [x0, x1, y0, y1] = [-3.5, 0, -7, -3.5];
	mm(b, 'plinthConcrete', x0 - 0.4, x1 + 0.4, y0 - 0.4, y1, 0, 1.4);
	mm(b, 'navyTower', x0, x1, y0, y1, 1.4, p.towerH);
	if (p.portholes)
		for (let j = 0; j < 3; j++) {
			const z = p.towerH - 2.2 - j * 3.2;
			for (const u of [-6.1, -4.4]) {
				extrude(b, 'ink', circle(0.42), [x1 + 0.01, u, z], [0, 1, 0], [0, 0, 1], [0.08, 0, 0]);
			}
			for (const u of [-2.6, -0.9]) {
				extrude(b, 'ink', circle(0.42), [u, y0 - 0.01, z], [1, 0, 0], [0, 0, 1], [0, -0.08, 0]);
			}
		}
	if (p.tank) b.cyl('tank', [-2.2, -5.6, p.towerH], 1.1, 2.4, 28);
	if (p.stair) {
		// Mustard wedge stair rising along +y up the tower's -y flank.
		const n = 10;
		const run = 0.5;
		for (let i = 0; i < n; i++)
			mm(
				b,
				'mustard',
				-2.6,
				-0.6,
				y0 - 0.4 - (n - i) * run,
				y0 - 0.4 - (n - i - 1) * run,
				0,
				0.45 * (i + 1)
			);
		mm(b, 'mustard', -2.6, -0.6, y0 - 0.4, y0, 0, 0.45 * n);
		const zTop = 0.45 * n + 1;
		rod(b, 'tube', [-0.6, y0 - 0.4 - n * run, 1.4], [-0.6, y0 - 0.4, zTop], 0.05);
		rod(b, 'tube', [-2.6, y0 - 0.4 - n * run, 1.4], [-2.6, y0 - 0.4, zTop], 0.05);
		for (let i = 0; i <= 5; i++) {
			const f = i / 5;
			const y = y0 - 0.4 - n * run + f * n * run;
			rod(b, 'tube', [-0.6, y, 0.45 * n * f + 0.4], [-0.6, y, 0.45 * n * f + 1.4], 0.03);
		}
	}
}

function hall(b: Build, p: Th18) {
	const [x0, x1, y0, y1] = [-4, 3, -3.5, 4];
	mm(b, 'plinthConcrete', x0, x1 + 0.3, y0 - 0.3, y1, 0, 1.6);
	mm(b, 'hallConcrete', x0, x1, y0, y1, 1.6, p.hallH);
	// Twin sky-blue gables, ridges along x, side by side along y.
	const n = p.gables;
	const gw = (y1 - y0) / n;
	for (let i = 0; i < n; i++) {
		const ya = y0 + i * gw;
		extrude(
			b,
			'skyRoof',
			[
				[0, 0],
				[gw, 0],
				[gw / 2, p.gableH]
			],
			[x1 + 0.2, ya, p.hallH],
			[0, 1, 0],
			[0, 0, 1],
			[x0 - x1 - 0.2, 0, 0]
		);
		if (p.crowSteps)
			for (let k = 0; k < p.steps; k++) {
				const f = (k + 0.5) / p.steps;
				const h = p.gableH * (1 - Math.abs(f * 2 - 1)) + 0.25;
				const half = gw / p.steps / 2;
				mm(
					b,
					'skyRoof',
					x1 - 0.2,
					x1 + 0.35,
					ya + f * gw - half,
					ya + f * gw + half,
					p.caps ? p.hallH + Math.max(0, h - 0.9) : p.hallH,
					p.hallH + h
				);
			}
	}
	if (p.windows) {
		paneGrid(b, '-y', y0, x0 + 1, x0 + 5, 4, p.hallH - 0.8, 3, 4);
		paneGrid(b, '+x', x1, y0 + 1, y0 + 4.4, 4.6, p.hallH - 0.6, 3, 3);
	}
	// Dark double garage doors.
	mm(b, 'garage', x1, x1 + 0.08, -0.2, 2.6, 0, 4.2);
	b.box('ink', [x1 + 0.1, 1.2, 0], [0.04, 0.06, 4.2]);
	if (p.pipes) {
		rod(b, 'copper', [x1 + 0.3, y0 + 0.3, 1], [x1 + 0.3, y0 + 0.3, p.hallH + 0.5], 0.11);
		rod(b, 'copper', [x1 + 0.3, y1 - 0.5, 3.5], [x1 + 0.3, y1 - 0.5, p.hallH - 0.5], 0.09);
	}
}

function terraceCork(b: Build, p: Th18) {
	const [x0, x1, y0, y1] = [-1, 6, 5, 11];
	if (p.terrace) {
		mm(b, 'terrCharcoal', x0, x1, y0, y1, 0, 1.4);
		mm(b, 'terrCream', x0, x1, y0, y1, 1.4, 2);
		// scalloped band hint
		for (let i = 0; i < 9; i++)
			mm(b, 'terrCharcoal', x1, x1 + 0.04, y0 + 0.35 + i * 0.66, y0 + 0.65 + i * 0.66, 1.25, 1.55);
		mm(b, 'plinthConcrete', x0, x1, y0, y1, 2, 2.5);
		for (let i = 0; i <= 10; i++)
			rod(
				b,
				'tube',
				[x1 - 0.1, y0 + (i * (y1 - y0)) / 10, 2.5],
				[x1 - 0.1, y0 + (i * (y1 - y0)) / 10, 3.5],
				0.03
			);
		rod(b, 'tube', [x1 - 0.1, y0, 3.5], [x1 - 0.1, y1, 3.5], 0.05);
		for (let i = 0; i <= 6; i++)
			rod(b, 'tube', [x1 - 0.1 - i, y0 + 0.1, 2.5], [x1 - 0.1 - i, y0 + 0.1, 3.5], 0.03);
		rod(b, 'tube', [x0 + 0.9, y0 + 0.1, 3.5], [x1 - 0.1, y0 + 0.1, 3.5], 0.05);
	}
	// Cantilevered cork box with a wrap ribbon window.
	const z = p.corkZ;
	const cx0 = -2;
	const cx1 = x1 - 1 + p.corkOver;
	const cy0 = 6;
	const cy1 = 12.5;
	mm(b, 'cork', cx0, cx1, cy0, cy1, z, z + 2.9);
	mm(b, 'pane', cx1 - 0.02, cx1 + 0.04, cy0 + 0.6, cy1 - 0.2, z + 0.5, z + 1.4);
	mm(b, 'pane', cx0 + 0.6, cx1 + 0.04, cy0 - 0.04, cy0 + 0.02, z + 0.5, z + 1.4);
	for (let i = 0; i < 12; i++)
		b.box('white', [cx1 + 0.05, cy0 + 0.6 + i * 0.5, z + 0.5], [0.04, 0.05, 0.9]);
	mm(b, 'corkDark', cx0, cx1, cy0, cy1, z - 0.25, z);
	// White core under the box (stair core).
	mm(b, 'white', -2, 0.5, 9, 12, 2.5, z - 0.25);
	if (p.strut && p.strutFront)
		rod(b, 'strut', [x1 - 1.6, 7.2, 2.5], [cx1 - 0.4, 9.8, z - 0.1], 0.22);
	else if (p.strut) rod(b, 'strut', [1.2, 6, 2.5], [cx1 - 0.8, 7.5, z - 0.1], 0.2);
}

function pergola(b: Build, p: Th18) {
	const [x0, x1, y0, y1, h] = [-7.5, -1.5, 5, 13, 8.5];
	const n = p.stripes;
	const w = (y1 - y0) / n;
	for (let i = 0; i < n; i++) {
		const tone: Tone = i % 2 ? 'stripeW' : 'stripeB';
		const ya = y0 + i * w;
		mm(b, tone, x0, x1, ya, ya + w, h, h + 0.5); // roof slats along x
	}
	// Two side legs (frames) striped vertically along x.
	const m = Math.round((x1 - x0) / w);
	for (const [ya, yb] of [
		[y0, y0 + 0.5],
		[y1 - 0.5, y1]
	] as const)
		for (let i = 0; i < m; i++) {
			const tone: Tone = i % 2 ? 'stripeW' : 'stripeB';
			mm(b, tone, x0 + i * w, x0 + (i + 1) * w, ya, yb, 2.5, h);
		}
	mm(b, 'yellow', x0 + 0.2, x0 + 3, y0 + 0.5, y0 + 3.5, h + 0.5, h + 0.9);
}

function trough(b: Build, p: Th18) {
	const [x0, x1, y0, y1] = [p.troughX, p.troughX + 7.5, 13, 16];
	mm(b, 'rust', x0, x1, y0, y1, 0, 0.4);
	b.hexa('rust', [
		[x0, y1 - 0.4, 0],
		[x1, y1 - 0.4, 0],
		[x1, y1, 0],
		[x0, y1, 0],
		[x0, y1 - 0.4, 6.5],
		[x1, y1 - 0.4, 2.5],
		[x1, y1, 2.5],
		[x0, y1, 6.5]
	]);
	b.hexa('rust', [
		[x0, y0, 0],
		[x0 + 0.4, y0, 0],
		[x0 + 0.4, y1, 0],
		[x0, y1, 0],
		[x0, y0, 6.5],
		[x0 + 0.4, y0, 6.5],
		[x0 + 0.4, y1, 6.5],
		[x0, y1, 6.5]
	]);
}

export function buildTh18(p: Th18): LabHouse {
	const b = new Build();
	if (p.grain) {
		const g = { amount: p.grain, cellM: 0.08 };
		for (const t of [
			'cork',
			'corkDark',
			'hallConcrete',
			'plinthConcrete',
			'rust',
			'mustard',
			'skyRoof',
			'navyTower'
		] as const)
			b.grain[t] = { ...g, amount: t === 'cork' || t === 'corkDark' ? p.grain * 1.6 : p.grain };
	}
	b.ink = { color: '--lab-ink', width: 1, opacity: 0.35, hidden: 0 };
	tower(b, p);
	hall(b, p);
	terraceCork(b, p);
	if (p.pergola) pergola(b, p);
	if (p.trough) trough(b, p);
	if (p.wild) {
		// Stack: lift the cork box onto the hall roof and tilt the strut across the gables.
		b.cyl('tank', [1.5, 9.5, 0], 1.6, 5, 28);
		rod(b, 'strut', [4, 2, p.hallH], [4.5, 9, p.corkZ + 2.9], 0.2);
	}
	return {
		drawables: b.parts,
		title: 'th-18 material cluster',
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}

export type { V3 };
