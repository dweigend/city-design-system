// th-06: exoskeleton hall with blue truss towers and ducts, red escalator tube, red skybridge, domes.
import { Build, deg, dome, lattice, rod, truss, trussBridge, type LabHouse, type V3 } from './kit';

export type Th06 = {
	bearing: number;
	elevation: number;
	zoom: number;
	hallW: number;
	hallD: number;
	levels: number;
	levelH: number;
	exo: boolean;
	exoGap: number;
	towers: number;
	ducts: boolean;
	tube: 'none' | 'straight' | 'zigzag' | 'wave';
	skybridge: boolean;
	domes: boolean;
	cluster: boolean;
	roofKit: boolean;
	pods: boolean;
	wild: boolean;
	glassFront: boolean;
	clusterH: number;
	domeAt: readonly [number, number];
	allLouver: boolean;
};

export const th06Base: Th06 = {
	bearing: 45,
	elevation: 30,
	zoom: 1,
	hallW: 40,
	hallD: 28,
	levels: 5,
	levelH: 4.6,
	exo: true,
	exoGap: 2,
	towers: 2,
	ducts: true,
	tube: 'zigzag',
	skybridge: true,
	domes: true,
	cluster: true,
	roofKit: true,
	pods: true,
	wild: false,
	glassFront: true,
	clusterH: 1,
	domeAt: [-6, 18],
	allLouver: false
};

function hall(b: Build, p: Th06) {
	const W = p.hallW;
	const D = p.hallD;
	const H = p.levels * p.levelH;
	const x0 = 0;
	const cx = x0 + W / 2;
	// Floor slabs, column-free (white).
	for (let i = 0; i <= p.levels; i++)
		b.box('white', [cx, 0, i * p.levelH], [W, D, i === p.levels ? 0.8 : 0.5]);
	// Inner pink/white cores and glass envelope.
	b.box('pink', [cx - W * 0.3, 2, 0], [5, 6, H]);
	b.box('white', [cx + W * 0.2, 4, 0], [4, 5, H]);
	if (p.glassFront) b.box('glass', [cx, 0, 0.5], [W - 1, D - 1, H - 0.5], 0, 'glass');
	// Exoskeleton: column grid outside the envelope on the front (-y) and right (+x) faces.
	if (p.exo) {
		const g = p.exoGap;
		const cols = 8;
		for (let i = 0; i <= cols; i++) {
			const x = x0 + (W * i) / cols;
			rod(b, 'pale', [x, -D / 2 - g, 0], [x, -D / 2 - g, H + 1], 0.28);
			rod(b, 'pale', [x, D / 2 + g, 0], [x, D / 2 + g, H + 1], 0.28);
			for (let l = 1; l <= p.levels; l++)
				rod(b, 'pale', [x, -D / 2 - g, l * p.levelH], [x, -D / 2, l * p.levelH], 0.16);
		}
		for (let l = 1; l <= p.levels; l++) {
			rod(b, 'pale', [x0, -D / 2 - g, l * p.levelH], [x0 + W, -D / 2 - g, l * p.levelH], 0.16);
			// X bracing in alternate bays.
		}
		for (let i = 0; i < cols; i += 2)
			for (let l = 0; l < p.levels; l++) {
				const xa = x0 + (W * i) / cols;
				const xb = x0 + (W * (i + 1)) / cols;
				rod(b, 'pale', [xa, -D / 2 - g, l * p.levelH], [xb, -D / 2 - g, (l + 1) * p.levelH], 0.08);
				rod(b, 'pale', [xb, -D / 2 - g, l * p.levelH], [xa, -D / 2 - g, (l + 1) * p.levelH], 0.08);
			}
		// Right face: steel-blue columns.
		const rows = 6;
		for (let j = 0; j <= rows; j++) {
			const y = -D / 2 + (D * j) / rows;
			rod(b, 'steel', [x0 + W + g, y, 0], [x0 + W + g, y, H + 1], 0.3);
			for (let l = 1; l <= p.levels; l++)
				rod(b, 'steel', [x0 + W + g, y, l * p.levelH], [x0 + W, y, l * p.levelH], 0.14);
		}
		for (let l = 1; l <= p.levels; l++)
			rod(b, 'steel', [x0 + W + g, -D / 2, l * p.levelH], [x0 + W + g, D / 2, l * p.levelH], 0.16);
		// Roof trusses spanning the hall (visible through glass roof edge).
		for (let i = 1; i < 4; i++)
			truss(
				b,
				'pale',
				[x0 + (W * i) / 4, -D / 2, H + 0.8],
				[x0 + (W * i) / 4, D / 2, H + 0.8],
				[0, 0, 2.2],
				8,
				0.1
			);
	}
	// Steel-blue lattice towers at the right corner(s).
	const t = [
		[x0 + W + p.exoGap + 2.2, -D / 2 - 0.5],
		[x0 + W + p.exoGap + 2.2, D / 2 - 6]
	];
	for (let i = 0; i < Math.min(p.towers, t.length); i++)
		lattice(b, 'steel', [t[i][0], t[i][1], 0], 3, 3, H + 4, 3, 0.15);
	// Blue louvered grid panel + yellow pods + pink lower box on the right facade.
	if (p.pods) {
		const fx = x0 + W + p.exoGap + 0.6;
		b.box('louver', [fx, 2, H * 0.45], [1, 9, H * 0.45]);
		if (p.allLouver)
			for (let k = 0; k < 3; k++)
				b.box('louver', [fx - 0.2, -10 + k * 9.5, H * 0.08], [0.6, 7, H * 0.3]);
		for (let k = 0; k < 4; k++)
			b.box('white', [fx + 0.55, -2 + k * 2.6, H * 0.45], [0.2, 0.25, H * 0.45]);
		for (let k = 0; k < 4; k++)
			b.box('white', [fx + 0.55, 2, H * 0.45 + k * ((H * 0.45) / 4)], [0.2, 9, 0.25]);
		b.box('yellow', [fx + 1, -0.5, H * 0.28], [2.4, 4, 4]);
		b.box('yellow', [fx + 1, 4.3, H * 0.28], [2.4, 4, 4]);
		b.box('pink', [fx + 1.5, 6, 0], [4, 6, 4.5]);
		b.box('peach', [fx + 1.5, -6, 0], [3, 4, 3]);
	}
	// Bundled light-blue ducts: risers on the right facade, runs over the roof.
	if (p.ducts) {
		const rx = x0 + W + p.exoGap + 0.5;
		for (let k = 0; k < 3; k++) {
			const y = D / 2 - 2 - k * 1.1;
			b.tube('duct', [rx + k * 0.3, y, 0], [rx + k * 0.3, y, H + 2.5], 0.45);
			b.tube('duct', [rx + k * 0.3, y, H + 2.5], [cx, y, H + 2.5], 0.45);
		}
		for (let k = 0; k < 2; k++) {
			const x = x0 + W * (0.35 + k * 0.08);
			b.tube('duct', [x, -D / 2 + 3, H + 2.5], [x, D / 2 + 2, H + 2.5], 0.5);
			b.tube('duct', [x, D / 2 + 2, H + 2.5], [x, D / 2 + 2, 0], 0.5);
		}
		b.tube('duct', [x0 + 3, D / 2 - 2, H + 3.6], [x0 + W, D / 2 - 2, H + 3.6], 0.6);
	}
	if (p.roofKit) {
		b.box('ductDeep', [cx - 4, 4, H + 0.8], [8, 4, 3]);
		b.box('ductDeep', [cx + 6, -2, H + 0.8], [6, 4, 2.6]);
		b.box('yellow', [cx + 10, -5, H + 0.8], [2.4, 2.4, 2.4]);
		b.box('yellow', [cx + 1, 1, H + 0.8], [2, 2, 2]);
		for (const [x, y] of [
			[cx + 12, 6],
			[cx + 16, 2]
		])
			dome(b, 'pale', [x, y, H + 0.8], 2.4);
		for (const [x, y] of [
			[cx - 8, 9],
			[cx - 5, 9]
		]) {
			b.cyl('pale', [x, y, H + 0.8], 1.3, 3, 14);
		}
		b.box('red', [x0 + 5, D / 2 - 2, H + 0.8], [3, 3, 4]);
		b.box('red', [x0 + 9, D / 2 - 1, H + 0.8], [3, 3, 3]);
		b.box('red', [x0 + W - 2, -2, H + 0.8], [2.4, 2.4, 2.4]);
	}
	return { H, W, D };
}

/** Red-framed glazed escalator tube along the front facade. */
function escalator(b: Build, p: Th06, H: number) {
	if (p.tube === 'none') return;
	const y = -p.hallD / 2 - p.exoGap - 2;
	const pts: V3[] =
		p.tube === 'wave'
			? Array.from({ length: 15 }, (_, i) => {
					const x = -26 + (i * (p.hallW + 24)) / 14;
					return [x, y, 6 + i * 0.75 + Math.sin(i * 1.1) * 2.2] as V3;
				})
			: p.tube === 'straight'
				? [
						[-22, y, 4],
						[p.hallW - 4, y, H - 2]
					]
				: [
						[-24, y, 5],
						[-12, y, 5],
						[-4, y, 9],
						[6, y, 9],
						[14, y, 13],
						[22, y, 13],
						[30, y, 17],
						[p.hallW - 2, y, 17]
					];
	for (let i = 0; i < pts.length - 1; i++) {
		const a = pts[i];
		const c = pts[i + 1];
		b.tube('glass', [a[0], a[1], a[2] + 1.3], [c[0], c[1], c[2] + 1.3], 1.4, 14);
		b.beam('red', [a[0], a[1] - 1.4, a[2] + 0.1], [c[0], c[1] - 1.4, c[2] + 0.1], 0.5, 0.5);
		b.beam('red', [a[0], a[1] - 1.4, a[2] + 2.7], [c[0], c[1] - 1.4, c[2] + 2.7], 0.3, 0.3);
		b.beam('pale', [a[0], a[1], a[2]], [c[0], c[1], c[2]], 2.6, 0.4);
		// Glazing ribs.
		const n = Math.max(2, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 1.6));
		for (let k = 0; k <= n; k++) {
			const f = k / n;
			const q: V3 = [a[0] + (c[0] - a[0]) * f, a[1] - 1.45, a[2] + (c[2] - a[2]) * f];
			rod(b, 'red', q, [q[0], q[1], q[2] + 2.7], 0.08);
		}
		// Support posts.
		if (i % 2 === 0) rod(b, 'red', [a[0], a[1] - 1.4, 0], [a[0], a[1] - 1.4, a[2]], 0.2);
	}
}

function cluster(b: Build, p: Th06, Hall: number) {
	if (!p.cluster) return;
	const H = Hall * p.clusterH;
	// Spiral stair tower (slender, pale).
	const sx = -14;
	const sy = 2;
	const sh = H + 6;
	b.cyl('pale', [sx, sy, 0], 1.1, sh, 16);
	for (let i = 0; i < 44; i++) {
		const a = i * 0.45;
		const z = 1 + (i * (sh - 4)) / 44;
		b.box(
			'pale',
			[sx + Math.cos(a) * 2.1, sy + Math.sin(a) * 2.1, z],
			[2, 0.7, 0.2],
			a + Math.PI / 2
		);
	}
	b.ring('pale', [sx, sy, 1], 3.1, 0.15, sh - 3, 24, 1);
	b.box('pale', [sx, sy, sh], [3.5, 3.5, 2.5]);
	// Left stacked cluster: white boxes, yellow stairs, pink fronts.
	const cx = -32;
	b.box('white', [cx, 4, 0], [8, 8, H + 4]);
	b.box('pale', [cx + 6, 0, 0], [6, 6, H * 0.55]);
	b.box('white', [cx - 4, -6, 0], [6, 6, H * 0.6]);
	b.box('pink', [cx - 4, -9.1, H * 0.3], [5, 0.3, 4]);
	b.box('white', [cx + 1, 4, H + 4], [6, 5, 4]);
	b.hexa('white', [
		[cx - 2, 1.5, H + 8],
		[cx + 4, 1.5, H + 8],
		[cx + 4, 6.5, H + 8],
		[cx - 2, 6.5, H + 8],
		[cx - 2, 4, H + 11],
		[cx + 4, 4, H + 11],
		[cx + 4, 4, H + 11],
		[cx - 2, 4, H + 11]
	]);
	b.box('white', [cx - 6, 2, H * 0.6], [6, 4, 5]);
	b.zigzag('yellow', [cx + 4.5, 8.4, 0], H + 2, 'y', 4, 3.2, 1.1);
	b.zigzag('yellow', [cx - 1, -9.4, 2], H * 0.55, 'x', 4, 3, 1.1);
	b.box('yellow', [cx + 3, -3, H * 0.45], [9, 3, 0.5]);
	b.box('yellow', [cx + 3, -3, H * 0.45 + 2], [9, 0.25, 0.25]);
	// Glass cube on top-right of cluster.
	b.box('glass', [cx + 9, 6, H * 0.55], [4, 4, 4], 0, 'glass');
	b.frame('pencil', [cx + 9, 6, H * 0.55], [4, 4], [H * 0.55 + 4], 0.12);
	// Pool + plaza at the front.
	b.box('pink', [-14, -22, 0], [16, 8, 0.25]);
	b.box('water', [-14, -22, 0.25], [14, 6, 0.1]);
	b.zigzag('yellow', [-6, -17, 0], 7, 'x', 3, 2.5, 1.0);
	for (const at of [
		[-40, -14, 0],
		[-38, -18, 0],
		[-26, -24, 0],
		[-2, -26, 0]
	] as V3[])
		b.tree(at, 3, 0.8);
}

function domes(b: Build, p: Th06) {
	if (!p.domes) return;
	const [dx, dy] = p.domeAt;
	b.cyl('pale', [dx, dy, 0], 9.4, 6, 28);
	dome(b, 'greenhouse', [dx, dy, 6], 9, 'matte', 9, 28, 'pencil');
	for (let i = 0; i < 9; i++)
		b.tree([dx + Math.cos(i * 0.7) * 5, dy + Math.sin(i * 0.7) * 5, 6], 4, 1);
	b.cyl('pale', [dx - 13, dy - 6, 0], 5.6, 4, 24);
	dome(b, 'greenhouse', [dx - 13, dy - 6, 4], 5.2, 'matte', 7, 24, 'pencil');
	// Yellow track behind.
	b.beam('yellow', [-20, 26, 9], [12, 30, 13], 2.4, 0.4);
}

function wild(b: Build, p: Th06, H: number) {
	if (!p.wild) return;
	// Second-level skybridge ring linking hall roof, tower and cluster.
	trussBridge(
		b,
		'red',
		[p.hallW / 2, -p.hallD / 2 - 1, H - 3],
		[p.hallW / 2, -p.hallD / 2 - 14, H - 3],
		3,
		2.4,
		6,
		'pale'
	);
	lattice(b, 'red', [p.hallW / 2, -p.hallD / 2 - 15.5, 0], 3, 3, H - 3, 3);
}

export function buildTh06(p: Th06): LabHouse {
	const b = new Build();
	b.box('base', [-4, 2, -0.5], [p.hallW + 52, p.hallD + 36, 0.5]);
	const { H } = hall(b, p);
	escalator(b, p, H);
	cluster(b, p, H);
	domes(b, p);
	if (p.skybridge) {
		trussBridge(b, 'red', [0, -4, H - 2], [-12.5, 1, H - 4], 3, 2.6, 7, 'pale');
		trussBridge(b, 'red', [-15.5, 2, H - 4], [-28, 2, H - 1], 3, 2.6, 6, 'pale');
	}
	wild(b, p, H);
	return {
		title: 'th-06 exoskeleton hall',
		drawables: b.parts,
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}
