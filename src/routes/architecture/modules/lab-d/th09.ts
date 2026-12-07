// th-09: three pale skeletal frame towers, red diagonal escalator, cobalt pipe wrap, yellow trusses, purple skywalks.
import {
	Build,
	deg,
	dome,
	lattice,
	rod,
	shift,
	truss,
	trussBridge,
	type LabHouse,
	type V3
} from './kit';

export type Th09 = {
	bearing: number;
	elevation: number;
	zoom: number;
	leftH: number;
	midH: number;
	rightH: number;
	spacing: number;
	skeleton: boolean;
	escalator: boolean;
	pipes: number;
	yellow: boolean;
	skywalks: 0 | 1 | 2;
	purpleW: number;
	gantry: boolean;
	stepped: boolean;
	wild: boolean;
	slabs: boolean;
	stagger: number;
	mixed: boolean;
};

export const th09Base: Th09 = {
	bearing: 35,
	elevation: 32,
	zoom: 1,
	leftH: 34,
	midH: 46,
	rightH: 38,
	spacing: 22,
	skeleton: true,
	escalator: true,
	pipes: 8,
	yellow: true,
	skywalks: 2,
	purpleW: 3,
	gantry: true,
	stepped: true,
	wild: false,
	slabs: true,
	stagger: 0,
	mixed: false
};

/** Open storey frame: posts on a grid, floor slabs, beams, optional X braces on one face. */
function skeleton(
	b: Build,
	p: Th09,
	[x, y]: readonly [number, number],
	w: number,
	d: number,
	h: number,
	storey: number,
	nx: number,
	ny: number
) {
	const levels = Math.round(h / storey);
	for (let i = 0; i <= nx; i++)
		for (let j = 0; j <= ny; j++) {
			const px = x - w / 2 + (w * i) / nx;
			const py = y - d / 2 + (d * j) / ny;
			const edge = i === 0 || j === 0 || i === nx || j === ny;
			if (edge || p.skeleton) b.box('pale', [px, py, 0], [0.45, 0.45, levels * storey]);
		}
	for (let l = 1; l <= levels; l++) {
		const z = l * storey;
		if (p.slabs && (l % 2 === 0 || l === levels)) b.box('white', [x, y, z - 0.35], [w, d, 0.35]);
		b.box('pale', [x, y - d / 2, z - 0.5], [w + 0.4, 0.4, 0.5]);
		b.box('pale', [x, y + d / 2, z - 0.5], [w + 0.4, 0.4, 0.5]);
		b.box('pale', [x - w / 2, y, z - 0.5], [0.4, d + 0.4, 0.5]);
		b.box('pale', [x + w / 2, y, z - 0.5], [0.4, d + 0.4, 0.5]);
	}
	if (p.skeleton)
		for (let l = 0; l < levels; l += 2) {
			const z0 = l * storey;
			const z1 = (l + 1) * storey;
			const xa = x + w / 2;
			rod(b, 'pencil', [xa, y - d / 2, z0], [xa, y - d / 2 + d / ny, z1], 0.1);
			rod(b, 'pencil', [xa, y - d / 2 + d / ny, z0], [xa, y - d / 2, z1], 0.1);
		}
	return levels * storey;
}

function leftTower(b: Build, p: Th09, cx: number) {
	const w = 14;
	const d = 12;
	const H = skeleton(b, p, [cx, 0], w, d, p.leftH, 3.4, 4, 3);
	// Inner cores and rooms.
	b.box('white', [cx - 4, 2, 0], [4, 4, H * 0.8]);
	b.box('pale', [cx + 3, 3, 0], [5, 5, H * 0.45]);
	dome(b, 'glass', [cx + 1, 1, H], 3.6, 'glass', 6, 20, 'pencil');
	b.box('red', [cx - 4, -3, H], [2.2, 1.6, 1.4]);
	b.box('red', [cx - 1.5, -3, H], [2.2, 1.6, 1.4]);
	// Red stair stack inside left bay.
	b.zigzag('red', [cx - w / 2 + 1.5, -2, 3.4], H * 0.6, 'y', 2, 1.7, 0.8);
	b.hedge([cx + 4, -3, H], [4, 3], 0.9);
	// Crimson diagonal escalator over the front (-y) face, continuing into a red bridge.
	if (p.escalator) {
		const y = -d / 2 - 1.8;
		const a: V3 = [cx - w / 2 - 6, y, 2.5];
		const c: V3 = [cx + w / 2 + 1, y, H - 4];
		b.channel('crimson', a, c, 2.2, 1.2, 0.3);
		b.tube('crimson', [a[0], a[1] - 1, a[2] + 1.8], [c[0], c[1] - 1, c[2] + 1.8], 0.18, 8);
		b.tube('crimson', [a[0], a[1] + 1, a[2] + 1.8], [c[0], c[1] + 1, c[2] + 1.8], 0.18, 8);
		b.beam('crimson', [cx - w / 2 - 22, y - 6, 2.5], [a[0], y, 2.5], 4, 0.6);
		rod(b, 'crimson', [cx - w / 2 - 18, y - 5, 0], [cx - w / 2 - 18, y - 5, 2], 0.35);
		rod(b, 'crimson', [cx - w / 2 - 12, y - 3, 0], [cx - w / 2 - 12, y - 3, 2], 0.35);
	}
	// Yellow open truss tower at the left corner.
	if (p.yellow) lattice(b, 'yellow', [cx - w / 2 - 3, -d / 2 + 2, 0], 3, 3, H * 0.55, 3, 0.16);
	// Low podium block in front.
	b.box('pale', [cx + 2, -d / 2 - 8, 0], [10, 6, 5]);
	return H;
}

function midTower(b: Build, p: Th09, cx: number) {
	const w = 10;
	const d = 10;
	const H = p.midH;
	// Base frame and solid core.
	skeleton(b, p, [cx, 0], w, d, H * 0.72, 4, 2, 2);
	b.box('white', [cx, 0, 0], [6, 6, H * 0.72]);
	// Upper pod ring + rocket core.
	b.box('pale', [cx, 0, H * 0.72], [w + 2, d + 2, 1]);
	b.cyl('white', [cx, 0, H * 0.72], 2.4, H * 0.24, 18);
	b.cyl('white', [cx, 0, H * 0.96], 1.4, 2.5, 18);
	for (const [ox, oy] of [
		[-5, 0],
		[5, 0],
		[0, 5]
	])
		b.cyl('pale', [cx + ox, oy, H * 0.73], 2.2, 5, 14);
	dome(b, 'glass', [cx - 2.5, -2.5, H * 0.72 + 1], 2.4, 'glass', 6, 18, 'pencil');
	// Cobalt pipe wrap: vertical runs with elbows around the faces.
	for (let k = 0; k < p.pipes; k++) {
		const side = k % 4;
		const off = -3.6 + (k >> 2) * 1.2 + (k % 2) * 0.6;
		const r = w / 2 + 0.8 + (k % 3) * 0.35;
		const base: V3 =
			side === 0
				? [cx + off, -r, 0]
				: side === 1
					? [cx + r, off, 0]
					: side === 2
						? [cx + off * 0.7, -r - 0.8, 0]
						: [cx + r + 0.8, off * 0.7, 0];
		const top = H * (0.45 + ((k * 37) % 25) / 100);
		const z1 = H * (0.18 + ((k * 13) % 20) / 100);
		const jog = side === 0 || side === 2 ? ([1.6, 0, 0] as V3) : ([0, 1.6, 0] as V3);
		const pA: V3 = [base[0], base[1], z1];
		const pB: V3 = [base[0] + jog[0], base[1] + jog[1], z1 + 1.4];
		b.tube('ductDeep', base, pA, 0.42, 10);
		b.tube('ductDeep', pA, pB, 0.42, 10);
		b.tube('ductDeep', pB, [pB[0], pB[1], top], 0.42, 10);
		b.tube('ductDeep', [pB[0], pB[1], top], [cx, (pB[1] - 0) * 0.6, top + 0.8], 0.42, 10);
	}
	// Yellow truss bands and gantry.
	if (p.yellow) {
		for (const z of [H * 0.32, H * 0.5]) {
			b.box('yellow', [cx, 0, z], [w + 3.2, d + 3.2, 2.2]);
			b.box('white', [cx, 0, z + 0.3], [w + 3.4, d + 3.4, 1.6]);
			truss(
				b,
				'yellow',
				[cx - w / 2 - 1.7, -d / 2 - 1.75, z],
				[cx + w / 2 + 1.7, -d / 2 - 1.75, z],
				[0, 0, 2.2],
				8,
				0.09
			);
			truss(
				b,
				'yellow',
				[cx + w / 2 + 1.75, -d / 2 - 1.7, z],
				[cx + w / 2 + 1.75, d / 2 + 1.7, z],
				[0, 0, 2.2],
				8,
				0.09
			);
		}
		if (p.gantry) {
			lattice(b, 'yellow', [cx - 1, 3, H * 0.72], 1.4, 1.4, H * 0.32, 2.5, 0.12);
			lattice(b, 'yellow', [cx - 1, -5, H * 0.72], 1.4, 1.4, H * 0.32, 2.5, 0.12);
			truss(b, 'yellow', [cx - 1, 3, H * 1.04], [cx - 1, -5, H * 1.04], [0, 0, 1.4], 5, 0.12);
		}
		b.box('yellow', [cx - w / 2 - 2, -d / 2, H * 0.6], [3, 3, 3]);
	}
	return H;
}

function rightTower(b: Build, p: Th09, cx: number) {
	const H = p.rightH;
	const w = 8;
	skeleton(b, p, [cx, 0], w, w, H * 0.55, 3.6, 2, 2);
	b.box('white', [cx, 0, 0], [5, 5, H * 0.55]);
	if (p.stepped) {
		b.box('white', [cx, 0, H * 0.55], [6.5, 6.5, H * 0.2]);
		b.box('pale', [cx, 0, H * 0.75], [5, 5, H * 0.15]);
		b.box('white', [cx, 0, H * 0.9], [3.4, 3.4, H * 0.1]);
		b.box('pale', [cx, 0.6, H], [2.4, 1.6, 1.8]);
	} else b.box('white', [cx, 0, H * 0.55], [6, 6, H * 0.45]);
	// Cobalt risers.
	for (let k = 0; k < 3; k++)
		b.tube('ductDeep', [cx + w / 2 + 0.6, -2 + k, 0], [cx + w / 2 + 0.6, -2 + k, H * 0.7], 0.3, 8);
	// Yellow cantilever box.
	if (p.yellow) {
		b.box('yellow', [cx - 4.2, -2, H * 0.72], [3.4, 3.4, 3.4]);
		b.box('white', [cx - 4.2, -2, H * 0.72 + 0.6], [2.4, 3.6, 2.2]);
		// Crimson/yellow truss frame on the far right.
		lattice(b, p.mixed ? 'yellow' : 'crimson', [cx + 12, -6, 0], 3, 3, H * 0.8, 3, 0.16);
		if (p.mixed) lattice(b, 'crimson', [cx + 12, -6, 0], 2, 2, H * 0.8, 4, 0.14);
		lattice(b, 'yellow', [cx + 12, -6, H * 0.8], 3, 3, 6, 3, 0.16);
		b.box('red', [cx + 12, -6, H * 0.5], [2.2, 2.2, 2.4]);
	}
	return H;
}

function walk(
	b: Build,
	p: Th09,
	a: V3,
	c: V3,
	tone: 'purple' | 'violet' | 'steel' | 'yellow' | 'crimson'
) {
	b.channel(tone, a, c, p.purpleW, 1.1, 0.3);
}

export function buildTh09(p: Th09): LabHouse {
	const b = new Build();
	b.box('base', [p.spacing * 0.6, 0, -0.5], [p.spacing * 3.4, 34, 0.5]);
	const s = p.spacing;
	// Streets.
	b.box('paving', [s * 0.6, -14, 0], [s * 3.4, 4, 0.05]);
	const xL = -s * 0.4;
	const xM = s;
	const xR = s * 1.95;
	const hL = leftTower(b, p, xL);
	let n = b.parts.length;
	const hM = midTower(b, p, xM);
	shift(b, n, 0, -p.stagger);
	n = b.parts.length;
	rightTower(b, p, xR);
	shift(b, n, 0, p.stagger);
	// Small low middle block between left and centre.
	b.box('pale', [(xL + xM) / 2 + 1, -6, 0], [6, 6, 14]);
	b.hedge([(xL + xM) / 2 + 1, -6, 14], [5, 5], 1);
	if (p.yellow)
		b.channel('yellow', [(xL + xM) / 2 - 6, -12, 6], [(xL + xM) / 2 + 2, -12, 6], 2.2, 2, 0.3);
	// Skywalk network.
	const yM = -p.stagger;
	const yR = p.stagger;
	if (p.skywalks >= 1) {
		walk(b, p, [xL + 7, -2, hL * 0.7], [xM - 5.5, -2 + yM, hL * 0.7], 'purple');
		walk(b, p, [xM + 5.5, 2 + yM, hM * 0.55], [xR - 4, 2 + yR, hM * 0.55], 'purple');
		walk(b, p, [xL + 7, 3, hL * 0.32], [xM - 5.5, 3 + yM, hL * 0.4], 'violet');
		walk(b, p, [xR + 4, 1 + yR, hM * 0.62], [xR + 18, 8 + yR, hM * 0.62], 'steel');
	}
	if (p.skywalks >= 2) {
		walk(b, p, [xM + 4, -2 + yM, hM * 0.82], [xR - 3.4, -2 + yR, hM * 0.82], 'purple');
		walk(b, p, [xL - 10, -1, hL * 0.72], [xL - 7, -1, hL * 0.72], 'purple');
		walk(b, p, [xR - 2, -7 + yR, 6], [xR + 16, -14 + yR, 6], 'purple');
		walk(b, p, [xR - 8, -9 + yR, 6], [xR - 2, -7 + yR, 6], 'crimson');
		b.box('purple', [xR + 16, -14 + yR, 0], [0.6, 0.6, 6]);
		walk(b, p, [xL + 7, -4, hL * 0.5], [xM - 5.5, -4 + yM, hL * 0.5], 'steel');
	}
	if (p.wild) {
		// Wild: a continuous purple ring at mid height around all three towers.
		const z = hM * 0.45;
		walk(b, p, [xL - 8, -9, z], [xR + 6, -9, z], 'purple');
		walk(b, p, [xL - 8, 9, z], [xR + 6, 9, z], 'purple');
		walk(b, p, [xL - 8, -9, z], [xL - 8, 9, z], 'violet');
		walk(b, p, [xR + 6, -9, z], [xR + 6, 9, z], 'violet');
		trussBridge(b, 'yellow', [xM, -9, hM * 0.9], [xR, -9, hM * 0.9], 2.4, 2, 8, null);
	}
	for (const at of [
		[xL - 14, -22, 0],
		[xL - 8, 12, 0],
		[xM + 9, -20, 0],
		[xR + 6, 14, 0]
	] as V3[])
		b.tree(at, 3.5, 1);
	return {
		title: 'th-09 three skeletal towers',
		drawables: b.parts,
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.92, zoom: p.zoom }
	};
}
