import type { Vec3 } from '$lib/core/geometry';
import { Builder, look, rng, type LabScene, type Look } from './kit';

/** Th-01 (cropped): two compact module groups joined by a high skybridge. The back-left group
 * stacks bright blocks with roof gardens, a white skeletal radar tower and a coral bridge pylon;
 * the front-right group stacks red, blue, yellow and white tiers with green terraces, an open
 * scaffold bay, rounded white roof pods, glass domes and ribbed skytubes. */
export type Th01 = Readonly<{
	/** Module size in m (plan) and storey height in m. */
	moduleM: number;
	/** Scale of the front group's modules against the back group. */
	frontK: number;
	/** Rib spacing of the glass tubes in m. */
	ribM: number;
	storeyM: number;
	/** Distance between the two groups in m (along x) and depth offset (y). */
	gapX: number;
	gapY: number;
	/** Height of the skybridge and pylon in m. */
	bridgeZ: number;
	pylonH: number;
	/** Height of the radar frame tower in m. */
	radarH: number;
	/** Storeys of the front group's tiers. */
	tiers: number;
	/** Share of roofs with gardens and tree density. */
	green: number;
	/** Number of rounded roof pods and glass domes. */
	pods: number;
	domes: number;
	tubeR: number;
	seed: number;
	bearing: number;
	elevation: number;
	zoom: number;
}>;

const base: Th01 = {
	moduleM: 6,
	frontK: 1.25,
	ribM: 2.4,
	storeyM: 4,
	gapX: 30,
	gapY: -10,
	bridgeZ: 26,
	pylonH: 32,
	radarH: 30,
	tiers: 3,
	green: 0.7,
	pods: 3,
	domes: 2,
	tubeR: 1.3,
	seed: 1,
	bearing: -0.75,
	elevation: 0.6,
	zoom: 1
};

const C = {
	mustard: look('mustard'),
	teal: look('teal'),
	pink: look('pink'),
	cobalt: look('cobalt'),
	red: look('red'),
	blue: look('blue'),
	yellow: look('yellow'),
	white: look('white'),
	pylon: look('pylon'),
	frame: look('white', { edge: false }),
	steel: look('steel', { edge: false }),
	terrace: look('terrace', { edge: false }),
	leaf: look('leaf', { edge: false }),
	moss: look('moss', { edge: false }),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass' }),
	window: look('ringdark', { finish: 'gloss', edge: false }),
	rib: look('white', { edge: false })
};

type Block = [x: number, y: number, z: number, w: number, d: number, h: number, colour: Look];

function blocks(b: Builder, list: Block[], p: Th01, r: () => number) {
	for (const [x, y, z, w, d, h, colour] of list) {
		b.box(x, x + w, y, y + d, z, z + h, colour);
		// Window strip on the front face.
		b.box(x + 0.6, x + w - 0.6, y - 0.08, y, z + h * 0.45, z + h * 0.75, C.window);
		if (r() < p.green) garden(b, x, y, z + h, w, d, p, r);
	}
}

function garden(
	b: Builder,
	x: number,
	y: number,
	z: number,
	w: number,
	d: number,
	p: Th01,
	r: () => number
) {
	b.box(x + 0.3, x + w - 0.3, y + 0.3, y + d - 0.3, z, z + 0.35, C.terrace);
	const n = Math.round(w * d * 0.06 * p.green);
	for (let i = 0; i < n; i++) {
		const [tx, ty] = [x + 1 + r() * (w - 2), y + 1 + r() * (d - 2)];
		const s = 0.7 + r() * 0.8;
		b.rod([tx, ty, z + 0.35], [tx, ty, z + 0.35 + s], 0.12, C.steel, 5);
		b.sphere([tx, ty, z + 0.6 + s * 1.4], s, r() < 0.5 ? C.leaf : C.moss, 8);
	}
}

function backGroup(b: Builder, p: Th01, r: () => number) {
	const m = p.moduleM;
	const s = p.storeyM;
	const list: Block[] = [
		[-m * 2, 0, 0, m, m * 2, s * 3, C.mustard],
		[-m, m * 0.5, 0, m, m * 1.5, s * 2.5, C.teal],
		[0, m, 0, m * 1.2, m, s * 3.5, C.yellow],
		[-m * 0.5, -m * 0.6, 0, m * 1.4, m * 1.1, s * 1.6, C.pink],
		[-m, m * 0.6, s * 2.5, m * 1.6, m * 1.2, s * 1.3, C.cobalt],
		[-m * 2, -m * 0.5, 0, m, m * 0.5, s * 1.2, C.red]
	];
	blocks(b, list, p, r);
	// Cube box on the cobalt roof.
	b.box(-m * 0.3, m * 0.3, m, m * 1.5, s * 3.8, s * 4.6, look('cream'));
	// Skeletal radar tower on the mustard block.
	const [x0, y0, z0] = [-m * 2 + 0.6, 0.6, s * 3];
	b.lattice(x0, x0 + 4.5, y0, y0 + 4.5, z0, p.radarH, 5, 0.35, C.frame);
	b.box(x0 + 0.5, x0 + 4, y0 + 0.5, y0 + 4, z0 + 4, z0 + 9, C.glass);
	b.sphere([x0 + 2.2, y0 + 2.2, p.radarH + 1], 1.4, C.white, 10);
	b.rod([x0 + 2.2, y0 + 2.2, p.radarH], [x0 + 2.2, y0 + 2.2, p.radarH + 5], 0.1, C.steel, 6);
	// Coral pylon: twin legs, cross beams, carrying the skybridge.
	const px = m * 1.6;
	const py = m * 1.2;
	for (const dy of [-1.8, 1.8])
		b.box(px - 0.8, px + 0.8, py + dy - 0.8, py + dy + 0.8, 0, p.pylonH, C.pylon);
	for (let z = 8; z < p.pylonH; z += 8)
		b.box(px - 0.6, px + 0.6, py - 2.6, py + 2.6, z, z + 0.8, C.pylon);
	b.box(px - 1, px + 1, py - 3, py + 3, p.pylonH, p.pylonH + 1.2, C.pylon);
	return [px, py] as const;
}

function frontGroup(b: Builder, p: Th01, r: () => number) {
	const m = p.moduleM * p.frontK;
	const s = p.storeyM;
	const [gx, gy] = [p.gapX, p.gapY];
	const tierColours = [
		[C.red, C.blue, C.white, C.yellow],
		[C.white, C.red, C.yellow, C.blue],
		[C.red, C.white, C.blue, C.white]
	];
	let top = 0;
	for (let t = 0; t < p.tiers; t++) {
		const inset = t * m * 0.35;
		const z = t * s * 1.6;
		const cols = tierColours[t % 3];
		const w = (m * 3.2 - inset * 2) / 2;
		const d = (m * 3 - inset * 2) / 2;
		const list: Block[] = [];
		for (let i = 0; i < 2; i++)
			for (let j = 0; j < 2; j++) {
				if (t > 0 && i === 1 && j === 0) continue; // open scaffold bay
				list.push([
					gx + inset + i * w,
					gy + inset + j * d,
					z,
					w - 0.2,
					d - 0.2,
					s * 1.6,
					cols[i * 2 + j]
				]);
			}
		blocks(b, list, p, r);
		if (t > 0)
			b.lattice(
				gx + inset + w,
				gx + inset + 2 * w - 0.2,
				gy + inset,
				gy + inset + d - 0.2,
				z,
				z + s * 1.6,
				2,
				0.25,
				C.steel
			);
		top = z + s * 1.6;
	}
	// Rounded white overhanging roof pods with glazed noses.
	const podSpots: [number, number, number][] = [
		[gx + m * 0.4, gy + m * 1.6, 0.9],
		[gx + m * 1.6, gy + m * 2.2, 1.1],
		[gx + m * 2.6, gy + m * 0.4, 0.8]
	];
	for (const [x, y, k] of podSpots.slice(0, p.pods)) {
		// Horizontal white capsule overhanging the roof edge, glazed nose band.
		const r0 = 2.3 * k;
		const zc = top + r0 + 0.6;
		b.box(x - 0.8, x + 0.8, y - 0.8, y + 0.8, top, zc, C.steel);
		b.pill([x + 3 * k, y, zc], [x - 4 * k, y - 2 * k, zc], r0, C.white, 14);
		b.porthole(
			[x - 4 * k - r0 * 0.7, y - 2 * k - r0 * 0.5, zc + 0.3],
			[-0.8, -0.6, 0.1],
			r0 * 0.45,
			C.white,
			C.window
		);
		b.box(x - 3 * k, x + 2 * k, y - r0 - 0.5 * k, y - r0 - 0.3 * k, zc - 0.2, zc + 0.9, C.window);
	}
	const domeSpots: [number, number][] = [
		[gx + m * 2.4, gy + m * 1.8],
		[gx + m * 3, gy + m * 2.6]
	];
	for (const [x, y] of domeSpots.slice(0, p.domes)) {
		b.column(x, y, 2.4, top, top + 1.2, C.white, 20);
		b.sphere([x, y, top + 1.2], 2.3, C.glass, 12);
	}
	// Ribbed skytubes across the roof between pods.
	b.ribbed(
		[
			[gx - 2, gy + m * 1.2, top + 4],
			[gx + m * 3.6, gy + m * 1.2, top + 4]
		],
		p.tubeR,
		C.glass,
		C.rib,
		p.ribM
	);
	b.ribbed(
		[
			[gx + m * 1.4, gy - 2, top - s * 0.8],
			[gx + m * 1.4, gy + m * 3.2, top - s * 0.8]
		],
		p.tubeR * 0.9,
		C.glass,
		C.rib,
		p.ribM
	);
	return [gx + m * 1.6, gy + m * 2.4, top] as const;
}

export function th01(p: Partial<Th01> = {}, id = 'th-01'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const r = rng(q.seed);
	const [px, py] = backGroup(b, q, r);
	const [fx, fy] = frontGroup(b, q, r);
	// High skybridge: a ribbed tube with a white deck from the pylon to the front group.
	const a: Vec3 = [px, py, q.bridgeZ];
	const e: Vec3 = [fx, fy, q.bridgeZ];
	b.ribbed([a, e], q.tubeR * 1.1, C.glass, C.rib, q.ribM);
	b.beam([px, py, q.bridgeZ - q.tubeR * 1.2], [fx, fy, q.bridgeZ - q.tubeR * 1.2], 0.6, C.white);
	b.box(fx - 1.2, fx + 1.2, fy - 1.2, fy + 1.2, 0, q.bridgeZ - 1, C.pylon);
	return {
		id,
		title: 'Two module groups and a skybridge',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: q.elevation, fill: 0.92, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th01Variants: Record<string, Partial<Th01>> = {
	v1a: { green: 0, pods: 0, domes: 0 },
	v1b: {},
	v1c: { gapX: 24, gapY: -6, bridgeZ: 22, pylonH: 28 },
	v1d: { tiers: 4, storeyM: 3.4, pods: 3, domes: 2 },
	v1e: { bearing: -0.5, elevation: 0.55, moduleM: 7 },
	v1f: { bearing: -1, elevation: 0.65, radarH: 36, green: 1 },
	// Round 2: parents v1e (bigger modules) and v1c (closer groups).
	v2a: { gapX: 24, gapY: -6, bridgeZ: 24, pylonH: 30, bearing: -0.6, elevation: 0.58, zoom: 1.25 },
	v2b: { gapX: 22, gapY: -8, moduleM: 6.5, frontK: 1.35, bearing: -0.55, zoom: 1.25 },
	v2c: { gapX: 22, gapY: -10, frontK: 1.4, tiers: 4, storeyM: 3.5, bearing: -0.7, zoom: 1.25 },
	// Wild: front group straight in front of the back group, very high bridge.
	v2d: { gapX: 14, gapY: -18, bridgeZ: 30, pylonH: 36, frontK: 1.5, bearing: -0.45, zoom: 1.2 },
	// Round 3: parents v2b (side by side) and v2d (front group ahead).
	v3a: { gapX: 22, gapY: -8, moduleM: 6.5, frontK: 1.35, bearing: -0.55, zoom: 1.05 },
	v3b: { gapX: 16, gapY: -16, bridgeZ: 30, pylonH: 36, frontK: 1.5, bearing: -0.45, zoom: 1.05 },
	v3c: {
		gapX: 14,
		gapY: -18,
		bridgeZ: 30,
		pylonH: 36,
		frontK: 1.5,
		tiers: 4,
		storeyM: 3.6,
		bearing: -0.45,
		zoom: 1.05
	},
	// Wild: steep high view from the side, everything green.
	v3d: {
		gapX: 22,
		gapY: -8,
		moduleM: 6.5,
		frontK: 1.35,
		bearing: -0.9,
		elevation: 0.68,
		green: 1,
		radarH: 36,
		zoom: 1.05
	},
	// Round 4: parents v3c and v3b; calmer tubes, four tiers.
	v4a: {
		gapX: 14,
		gapY: -18,
		bridgeZ: 30,
		pylonH: 36,
		frontK: 1.5,
		tiers: 4,
		storeyM: 3.6,
		bearing: -0.55,
		elevation: 0.6,
		ribM: 3,
		zoom: 1.05
	},
	v4b: {
		gapX: 16,
		gapY: -16,
		bridgeZ: 30,
		pylonH: 36,
		frontK: 1.5,
		tiers: 4,
		storeyM: 3.6,
		pods: 2,
		ribM: 3,
		bearing: -0.45,
		zoom: 1.05
	}
};
