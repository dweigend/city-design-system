// th-16: cutaway section. Mint fluted box with black roof truss grid, white rounded grid screen,
// charcoal switchback stair, theater cavity, striped awnings, soil block and open basement.
import { Build, deg, extrude, fillet, rod, type LabHouse, type Tone, type V3 } from './kit';

export type Th16 = {
	bearing: number;
	elevation: number;
	zoom: number;
	boxH: number;
	screen: boolean;
	fillet: number;
	roofGrid: boolean;
	sawtooth: boolean;
	stair: boolean;
	theater: boolean;
	soil: boolean;
	basement: boolean;
	signs: boolean;
	flutes: boolean;
	awnings: boolean;
	soilDepth: number;
	explode: number;
	cols: number;
	bar: number;
	soilW: number;
	w: number;
	d: number;
	cavity: number;
};

export const th16Base: Th16 = {
	bearing: 40,
	elevation: 30,
	zoom: 1,
	boxH: 15,
	screen: true,
	fillet: 0.9,
	roofGrid: true,
	sawtooth: true,
	stair: true,
	theater: true,
	soil: true,
	basement: true,
	signs: true,
	flutes: true,
	awnings: true,
	soilDepth: 10,
	explode: 0,
	cols: 3,
	bar: 0.9,
	soilW: 13,
	w: 12,
	d: 10,
	cavity: 7
};

let W = 12; // x
let D = 10; // y
const Z_THEATER = 6.5;

/** Rounded-corner opening grid in the plane x = x0 (facing +x), bars of thickness t and depth dep. */
function screenGrid(
	b: Build,
	tone: Tone,
	x0: number,
	ys: number[],
	zs: number[],
	t: number,
	dep: number,
	r: number,
	archRows: number[]
) {
	const y0 = ys[0];
	const y1 = ys[ys.length - 1];
	const z0 = zs[0];
	const z1 = zs[zs.length - 1];
	for (const y of ys) b.box(tone, [x0 + dep / 2, y, z0], [dep, t, z1 - z0 + t / 2]);
	for (const z of zs) b.box(tone, [x0 + dep / 2, (y0 + y1) / 2, z - t / 2], [dep, y1 - y0 + t, t]);
	// Fillets at every opening corner (profile in the y/z plane, extruded along x).
	for (let i = 0; i < ys.length - 1; i++)
		for (let j = 0; j < zs.length - 1; j++) {
			const ya = ys[i] + t / 2;
			const yb = ys[i + 1] - t / 2;
			const za = zs[j] + t / 2;
			const zb = zs[j + 1] - t / 2;
			const arch = archRows.includes(j);
			const rTop = arch ? (yb - ya) / 2 : r;
			const prof = fillet(1, arch ? 10 : 6);
			const X: V3 = [1, 0, 0];
			const corner = (yc: number, zc: number, sy: number, sz: number, rr: number) =>
				extrude(b, tone, prof, [x0, yc, zc], [0, sy * rr, 0], [0, 0, sz * rr], [dep * X[0], 0, 0]);
			corner(ya, za, 1, 1, r);
			corner(yb, za, -1, 1, r);
			corner(ya, zb, 1, -1, rTop);
			corner(yb, zb, -1, -1, rTop);
		}
}

function stripedAwning(b: Build, a: V3, c: V3, out: V3, n: number) {
	for (let i = 0; i < n; i++) {
		const f0 = i / n;
		const f1 = (i + 1) / n;
		const p0: V3 = [a[0] + (c[0] - a[0]) * f0, a[1] + (c[1] - a[1]) * f0, a[2]];
		const p1: V3 = [a[0] + (c[0] - a[0]) * f1, a[1] + (c[1] - a[1]) * f1, a[2]];
		const tone: Tone = i % 2 ? 'white' : 'awningBlue';
		b.hexa(tone, [
			[p0[0], p0[1], p0[2] - 0.1],
			[p1[0], p1[1], p1[2] - 0.1],
			[p1[0] + out[0], p1[1] + out[1], p1[2] + out[2] - 0.1],
			[p0[0] + out[0], p0[1] + out[1], p0[2] + out[2] - 0.1],
			[p0[0], p0[1], p0[2]],
			[p1[0], p1[1], p1[2]],
			[p1[0] + out[0], p1[1] + out[1], p1[2] + out[2]],
			[p0[0] + out[0], p0[1] + out[1], p0[2] + out[2]]
		]);
		// Scalloped valance.
		b.box(
			tone,
			[
				p0[0] + out[0] + (p1[0] - p0[0]) / 2,
				p0[1] + out[1] + (p1[1] - p0[1]) / 2,
				p0[2] + out[2] - 0.8
			],
			[
				Math.abs(p1[0] - p0[0]) + 0.05 + Math.abs(out[1]) * 0 + 0.1,
				Math.abs(p1[1] - p0[1]) + 0.1,
				0.7
			]
		);
	}
}

function groundFloor(b: Build, p: Th16) {
	b.box('pale', [0, 0, 0], [W, D, 0.5]);
	// Cream shopfront posts on +x and -y faces with warm glass.
	for (let i = 0; i <= 6; i++) {
		b.box('cream', [W / 2 - 0.2, -D / 2 + (D * i) / 6, 0.5], [0.35, 0.35, 4.3]);
		b.box('cream', [-W / 2 + (W * i) / 6, -D / 2 + 0.2, 0.5], [0.35, 0.35, 4.3]);
	}
	b.box('butter', [0.3, 0.3, 0.5], [W - 1.4, D - 1.4, 4], 0, 'glass');
	b.box('orange', [-2, -1, 0.5], [3, 2, 1.8]);
	b.box('pale', [0, 0, 4.8], [W + 0.6, D + 0.6, 0.9]);
	if (p.awnings) {
		stripedAwning(b, [W / 2, -1, 4.6], [W / 2, D / 2, 4.6], [1.8, 0, -1], 7);
		stripedAwning(b, [-W / 2 + 1, -D / 2, 4.6], [W / 2 - 5, -D / 2, 4.6], [0, -1.8, -1], 8);
	}
	// Lamps on the sidewalk.
	for (const y of [-3, 3]) {
		rod(b, 'black', [W / 2 + 2.6, y, 0], [W / 2 + 2.6, y, 4.5], 0.08);
		b.cyl('cream', [W / 2 + 2.6, y, 4.5], 0.35, 0.5, 8);
	}
}

function theaterLevel(b: Build, p: Th16) {
	const z = Z_THEATER;
	// Cantilevered floor (wood top) that sticks out on -y and -x.
	b.box('pale', [-1, -1, z - 0.6], [W + 2, D + 2, 0.6]);
	b.box('stage', [-1, -1, z], [W + 1.6, D + 1.6, 0.15]);
	if (!p.theater) return;
	// Red curtain back + side, stage + seat rows.
	const c = p.cavity;
	b.box('curtain', [-W / 2 + 0.4, 1, z], [0.4, D - 2, c]);
	b.box('curtain', [-W / 2 + 2.5, D / 2 - 1, z], [4.6, 0.4, c]);
	for (let k = 0; k < 5; k++)
		b.box('curtain', [-W / 2 + 0.7, -3 + k * 1.6, z + c - 0.4], [0.6, 0.9, 0.5]);
	b.box('curtain', [-W / 2 + 1.6, -D / 2 + 1.2, z + 1.2], [2.2, 0.3, c - 1.2]);
	b.box('curtain', [-W / 2 + 4, -D / 2 + 1.2, z + c - 1.4], [7, 0.3, 1.4]);
	b.box('stage', [-W / 2 + 3, 1, z], [5, D - 3, 1.2]);
	for (let r = 0; r < 4; r++)
		b.box('crimson', [-0.5 + r * 1.2, 0.5, z + 0.15 + r * 0.25], [0.7, D - 4, 0.8]);
	// Small orange bar counter.
	b.box('orange', [2.5, -3.5, z], [2.5, 1.5, 1.2]);
}

function upperBox(b: Build, p: Th16) {
	const z0 = Z_THEATER;
	const z1 = Z_THEATER + p.cavity + p.boxH; // box top
	// Mint translucent hull.
	b.box('mintGlass', [0, 0.5, z0 + p.cavity], [W, D - 1, z1 - z0 - p.cavity], 0, 'glass');
	// Back walls (solid mint) so the hull reads solid.
	b.box('mintWall', [0, D / 2 - 0.2, z0], [W, 0.4, z1 - z0]);
	b.box('mintWall', [-W / 2 + 0.2, 0.5, z0 + p.cavity], [0.4, D - 1, z1 - z0 - p.cavity]);
	// Flutes: vertical ribs on the -y face and +x face.
	if (p.flutes) {
		for (let i = 0; i <= 18; i++)
			b.box(
				'mintWall',
				[-W / 2 + (W * i) / 18, -D / 2 + 1, z0 + p.cavity],
				[0.18, 0.3, z1 - z0 - p.cavity]
			);
		for (let i = 0; i <= 14; i++)
			b.box('mintWall', [W / 2, -D / 2 + 1 + ((D - 1) * i) / 14, z0], [0.3, 0.18, z1 - z0]);
	}
	// Sawtooth top edge along x (three teeth).
	if (p.sawtooth) {
		const n = 3;
		const tw = W / n;
		for (let k = 0; k < n; k++) {
			const xa = -W / 2 + k * tw;
			b.hexa('mintWall', [
				[xa, -D / 2 + 1, z1],
				[xa + tw, -D / 2 + 1, z1],
				[xa + tw, D / 2, z1],
				[xa, D / 2, z1],
				[xa, -D / 2 + 1, z1],
				[xa + tw, -D / 2 + 1, z1 + 3.2],
				[xa + tw, D / 2, z1 + 3.2],
				[xa, D / 2, z1]
			]);
		}
	}
	// Black 3x3 open roof truss grid on top.
	if (p.roofGrid) {
		const zt = z1 + (p.sawtooth ? 3.2 : 0) + 0.2;
		const h = 2.6;
		for (let i = 0; i <= 3; i++) {
			const x = -W / 2 + (W * i) / 3;
			const y = -D / 2 + 1 + ((D - 1) * i) / 3;
			for (const zz of [zt, zt + h]) {
				b.box('black', [x, 0.5, zz], [0.3, D - 1, 0.3]);
				b.box('black', [0, y, zz], [W, 0.3, 0.3]);
			}
			for (let j = 0; j <= 3; j++) {
				const yy = -D / 2 + 1 + ((D - 1) * j) / 3;
				b.box('black', [x, yy, zt], [0.3, 0.3, h]);
			}
			if (i < 3)
				for (let j = 0; j < 3; j++) {
					const yy = -D / 2 + 1 + ((D - 1) * j) / 3;
					rod(b, 'black', [x, yy, zt], [x + W / 3, yy, zt + h], 0.09);
					rod(b, 'black', [-W / 2, y, zt], [-W / 2, y + (D - 1) / 3, zt + h], 0.09);
				}
		}
	}
	return z1;
}

function front(b: Build, p: Th16, z1: number) {
	if (p.screen) {
		const ya = -D / 2 + 0.6;
		const yb = D / 2 - 0.2;
		const ys = Array.from({ length: p.cols + 1 }, (_, i) => ya + ((yb - ya) * i) / p.cols);
		const zs =
			p.cols <= 2
				? [Z_THEATER - 1, Z_THEATER + 5.5, Z_THEATER + 12, z1 - 0.5]
				: [Z_THEATER - 1, Z_THEATER + 5, Z_THEATER + 10.5, Z_THEATER + 16, z1 - 1];
		screenGrid(b, 'white', W / 2 + 0.3, ys, zs, p.bar, 1.1, p.fillet, [0]);
	}
	if (!p.signs) return;
	// Dark square clock medallion at the top.
	b.box('black', [W / 2 + 1.2, 0.5, z1 - 0.5], [0.6, 3.6, 4.2]);
	b.box('pale', [W / 2 + 1.55, 0.5, z1 + 0.4], [0.1, 2.6, 2.6]);
	b.box('black', [W / 2 + 1.6, 0.5, z1 + 1.6], [0.1, 0.15, 1.1]);
	// Pale-pink stepped vertical sign in front.
	for (let k = 0; k < 6; k++)
		b.box(
			'pinkSign',
			[W / 2 + 2.4, -1.2 + (k % 2) * 0.7, Z_THEATER + 1 + k * 1.7],
			[0.7, 2.2, 1.4]
		);
	// Dark vertical marquee sign on the right.
	b.box('charcoal', [W / 2 + 2.4, D / 2 + 0.8, Z_THEATER + 2], [0.5, 1.4, 9]);
	for (let k = 0; k < 8; k++)
		b.box('curtain', [W / 2 + 2.7, D / 2 + 0.8, Z_THEATER + 2.6 + k * 1.05], [0.1, 0.8, 0.6]);
	// Crane jib.
	rod(b, 'pencil', [W / 2 + 1, D / 2 - 1, z1 + 2], [W / 2 + 6, D / 2 - 1, z1 + 4.5], 0.1);
	rod(b, 'pencil', [W / 2 + 6, D / 2 - 1, z1 + 4.5], [W / 2 + 6, D / 2 - 1, 0.5], 0.03);
}

function stair(b: Build, p: Th16) {
	if (!p.stair) return;
	const y = -D / 2 - 2.2;
	// Switchback flights hanging off the -y face, wrapping the -x corner.
	b.zigzag('charcoal', [-2, y, 0.6], Z_THEATER, 'x', 5, 3, 1.6, 0.35);
	b.zigzag('charcoal', [-W / 2 - 2.5, -1, Z_THEATER], Z_THEATER + 6, 'y', 4, 3, 1.6, 0.35);
	// Fine vertical rails.
	for (let i = 0; i <= 26; i++) {
		const x = -5 + (i * 6.5) / 26;
		const zb = 0.6 + ((i % 13) / 13) * 3;
		rod(b, 'black', [x, y - 0.85, zb], [x, y - 0.85, zb + 1.3], 0.03);
	}
	b.beam('black', [-5, y - 0.85, 1.9], [1.5, y - 0.85, Z_THEATER + 1.3], 0.1, 0.1);
	for (let i = 0; i <= 20; i++) {
		const yy = -4 + (i * 6) / 20;
		rod(
			b,
			'black',
			[-W / 2 - 3.35, yy, Z_THEATER],
			[-W / 2 - 3.35, yy, Z_THEATER + 1.3 + (i / 20) * 3],
			0.03
		);
	}
	b.box('charcoal', [-W / 2 - 2.5, -4.5, Z_THEATER - 0.3], [2, 3, 0.35]);
}

function underground(b: Build, p: Th16) {
	const depth = p.soilDepth;
	const ex = p.explode;
	// Soil block under the street in front of the +x face (strata).
	if (p.soil) {
		const sw = p.soilW;
		const sx = W / 2 + sw / 2;
		const sd = D + 4;
		const strata: [Tone, number][] = [
			['earthLight', 1],
			['earth', depth * 0.35],
			['earthLight', depth * 0.15],
			['earth', depth * 0.25],
			['earthDark', depth * 0.25 - 1]
		];
		let z = 0;
		for (const [tone, h] of strata) {
			b.box(tone, [sx, 0, z - h - ex], [sw, sd, h]);
			z -= h;
		}
		b.box('asphalt', [sx + 2.5, 0, 0 - ex], [sw - 5, sd, 0.35]);
		b.box('paving', [W / 2 + 2, 0, 0 - ex], [4, sd, 0.4]);
	}
	// Basement room below the building, cut open on -y.
	if (p.basement) {
		const bz = -6.5 - ex;
		b.box('concreteDark', [0, 0, bz - 0.6], [W, D, 0.6]);
		b.box('concreteDark', [0, D / 2 - 0.3, bz], [W, 0.6, 6.5]);
		b.box('concreteDark', [-W / 2 + 0.3, 0, bz], [0.6, D, 6.5]);
		b.box('concrete', [W / 2 - 0.3, 0, bz], [0.6, D, 6.5]);
		b.box('white', [0, D / 2 - 0.65, bz], [W - 1.2, 0.1, 6.4]);
		// Arched shopfront inside on the back wall + awning.
		for (let i = 0; i < 5; i++)
			b.box('cream', [-W / 2 + 1.5 + i * 1.4, D / 2 - 0.9, bz], [0.3, 0.3, 3.6]);
		b.box('cream', [-W / 2 + 4.3, D / 2 - 0.9, bz + 3.6], [6, 0.3, 0.4]);
		stripedAwning(
			b,
			[-W / 2 + 1, D / 2 - 1, bz + 4.6],
			[-W / 2 + 7.5, D / 2 - 1, bz + 4.6],
			[0, -1.6, -0.9],
			6
		);
		b.box('wood', [2.5, 1, bz], [2.6, 1.4, 1]);
		b.box('stage', [2.5, 1, bz + 1], [2.8, 1.6, 0.15]);
		// Escalator/stair down from street level.
		b.steps('charcoal', [3.5, D / 2 - 2, bz + 0.1], [W / 2 - 1.5, D / 2 - 2, -0.2], 1.2, 0.3);
	}
}

export function buildTh16(p: Th16): LabHouse {
	const b = new Build();
	W = p.w;
	D = p.d;
	groundFloor(b, p);
	theaterLevel(b, p);
	const z1 = upperBox(b, p);
	front(b, p, z1);
	stair(b, p);
	underground(b, p);
	return {
		title: 'th-16 cutaway theater block',
		drawables: b.parts,
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}
