import { Builder, look, type LabScene } from './kit';

/** Th-26: a tight cluster of three abutting colour volumes on one concrete plinth (pink cube,
 * navy porthole slab, mint loggia house) and a mustard stair on a solid wedge. */
export type Th26 = Readonly<{
	/** Pink cube side and height in m. */
	cubeM: number;
	cubeD: number;
	cubeH: number;
	/** Navy slab width (x), depth (y) and height in m. */
	slabW: number;
	slabD: number;
	slabH: number;
	/** Mint width, depth, height and set-back from the front in m. */
	mintW: number;
	mintD: number;
	mintH: number;
	mintBack: number;
	plinthM: number;
	/** Stair landing height above the plinth top in m, and run length. */
	stairRise: number;
	stairRun: number;
	/** 'wedge' = solid wedge plinth, 'flight' = thin flight, 'none'. */
	stair: 'wedge' | 'flight' | 'none';
	/** Window grid columns x rows on the pink front. */
	window: readonly [number, number];
	porthole: number;
	/** 'cluster' = 3 abutting bodies; 'two' = pink + navy only; 'row' = all three in a row. */
	layout: 'cluster' | 'two' | 'row';
	details: boolean;
	/** Navy slab front offset in m: negative protrudes before the pink face. */
	slabFront: number;
	bearing: number;
	zoom: number;
}>;

const base: Th26 = {
	cubeM: 8,
	cubeD: 10,
	cubeH: 11,
	slabW: 4.2,
	slabD: 3.6,
	slabH: 15.5,
	mintW: 3.8,
	mintD: 7,
	mintH: 11,
	mintBack: 1.5,
	plinthM: 2,
	stairRise: 4,
	stairRun: 6.5,
	stair: 'wedge',
	window: [4, 5],
	porthole: 0.42,
	layout: 'cluster',
	details: true,
	slabFront: 0,
	bearing: -0.82,
	zoom: 1.02
};

const C = {
	concrete: look('concrete', { grain: { amount: 0.12, cellM: 0.08 } }),
	pink: look('rose'),
	navy: look('navy'),
	mint: look('mint'),
	mustard: look('mustard'),
	tread: look('mustard', { edge: false }),
	dark: look('charcoal', { edge: false }),
	hole: look('dark', { edge: false }),
	frame: look('white', { edge: false }),
	pane: look('steel', { edge: false }),
	rim: look('white', { edge: false }),
	glass: look('glass', { finish: 'glass', opacity: '--alpha-glass', edge: false }),
	rail: look('charcoal', { edge: false })
};

function pinkCube(b: Builder, p: Th26, z0: number, x0: number) {
	const s = p.cubeM;
	const d = p.cubeD;
	const z1 = z0 + p.cubeH;
	b.box(x0, x0 + s, 0, d, z0, z1, C.pink);
	// Parapet lip.
	b.box(x0, x0 + s, 0, d, z1, z1 + 0.35, C.pink);
	b.box(x0 + 0.35, x0 + s - 0.35, 0.35, d - 0.35, z1 + 0.02, z1 + 0.36, C.pink);
	if (!p.details) return z1;
	// Large recessed multi-pane window on the front face (-y), towards the slab.
	const [cols, rows] = p.window;
	const wx0 = x0 + s * 0.36;
	const wx1 = x0 + s * 0.86;
	const wz0 = z0 + 1.4;
	const wz1 = z0 + p.cubeH * 0.78;
	b.box(wx0, wx1, -0.04, 0.02, wz0, wz1, C.pane);
	b.box(wx0 - 0.15, wx1 + 0.15, -0.06, 0, wz0 - 0.15, wz0, C.frame);
	for (let i = 0; i <= cols; i++) {
		const x = wx0 + ((wx1 - wx0) * i) / cols;
		b.box(x - 0.07, x + 0.07, -0.1, 0, wz0, wz1, C.frame);
	}
	for (let j = 0; j <= rows; j++) {
		const z = wz0 + ((wz1 - wz0) * j) / rows;
		b.box(wx0, wx1, -0.1, 0, z - 0.07, z + 0.07, C.frame);
	}
	return z1;
}

function penthouse(b: Builder, p: Th26, z: number, x0: number) {
	const [a, c] = [x0 + 0.6, p.cubeD - 3.8];
	b.box(a, a + 3.2, c, c + 3.2, z, z + 3, C.mustard);
	b.box(a + 0.8, a + 2.4, c - 0.05, c, z + 1.4, z + 1.9, C.dark);
}

function navySlab(b: Builder, p: Th26, z0: number, x0: number) {
	const z1 = z0 + p.slabH;
	const [w, d] = [p.slabW, p.slabD];
	const f = p.slabFront;
	b.box(x0, x0 + w, f, f + d, z0, z1, C.navy);
	// Open roof slot.
	b.box(x0 + 0.4, x0 + w - 0.4, f + 0.4, f + d - 0.4, z1 - 0.3, z1 + 0.01, C.dark);
	if (!p.details) return;
	const r = p.porthole;
	for (let row = 0; row < 3; row++) {
		const z = z0 + 2.5 + row * 3.2;
		for (const fx of [0.3, 0.7]) {
			b.disc([x0 + w * fx, f - 0.03, z], [0, 1, 0], r * 1.25, 0.06, C.rim);
			b.disc([x0 + w * fx, f - 0.06, z], [0, 1, 0], r, 0.06, C.hole);
		}
		// Side portholes on the left face, above the pink roof only.
		if (z > z0 + p.cubeH)
			for (const fy of [0.3, 0.7]) {
				b.disc([x0 - 0.03, f + d * fy, z], [1, 0, 0], r * 1.25, 0.06, C.rim);
				b.disc([x0 - 0.06, f + d * fy, z], [1, 0, 0], r, 0.06, C.hole);
			}
	}
	// Dark doorway on the upper left face, opening onto the pink roof.
	b.box(x0 - 0.04, x0, f + 0.6, f + 1.8, z0 + p.cubeH + 0.35, z0 + p.cubeH + 3, C.dark);
}

function mint(b: Builder, p: Th26, z0: number, x0: number, y0: number) {
	const z1 = z0 + p.mintH;
	const [w, d] = [p.mintW, p.mintD];
	b.box(x0, x0 + w, y0, y0 + d, z0, z1, C.mint);
	if (!p.details) return;
	// Recessed upper loggia: a dark void framed by mint on the front face.
	b.box(x0 + 0.4, x0 + w - 0.4, y0 - 0.03, y0 + 0.02, z1 - 3.2, z1 - 0.6, C.dark);
	b.box(x0 + 0.4, x0 + w - 0.4, y0 - 0.05, y0 + 1.2, z1 - 3.2, z1 - 3.0, C.mint);
	// Arched doorway at stair landing height.
	const dz = z0 + p.stairRise;
	const cx = x0 + w / 2;
	b.box(cx - 0.65, cx + 0.65, y0 - 0.03, y0 + 0.02, dz, dz + 1.9, C.dark);
	b.disc([cx, y0 - 0.005, dz + 1.9], [0, 1, 0], 0.65, 0.05, C.dark, 20);
}

function stair(b: Builder, p: Th26, z0: number, xEnd: number, yFront: number) {
	const w = 1.7;
	const n = 12;
	const run = p.stairRun;
	const rise = p.stairRise;
	const x0 = xEnd - run - 1.8;
	const y1 = Math.min(0, p.slabFront);
	const y0 = y1 - w;
	// Landing reaches back to the set-back door.
	if (yFront > 0) b.box(x0 + run, x0 + run + 1.8, 0, yFront, z0, z0 + rise, C.mustard);
	if (p.stair === 'wedge') {
		// Solid wedge plinth: side profile triangle extruded across the width.
		b.extrude(
			[
				[0, 0],
				[run, 0],
				[run, rise - 0.25],
				[0, 0]
			].slice(0, 3) as [number, number][],
			[x0, y0, z0],
			[1, 0, 0],
			[0, 0, 1],
			[0, 1, 0],
			w,
			C.mustard
		);
		b.box(x0 + run, x0 + run + 1.8, y0, y1 + 0.01, z0, z0 + rise, C.mustard);
	} else b.box(x0 + run, x0 + run + 1.8, y0, y1, z0 + rise - 0.3, z0 + rise, C.mustard);
	b.steps(
		[x0, y0, z0],
		[1, 0],
		run,
		rise,
		w,
		n,
		p.stair === 'wedge' ? C.tread : C.mustard,
		0.25,
		p.stair === 'wedge'
	);
	// Dark tread noses.
	for (let i = 0; i < n; i++) {
		const x = x0 + (run * i) / n;
		const z = z0 + (rise * (i + 1)) / n;
		b.box(x, x + 0.06, y0, y1, z - 0.04, z + 0.02, C.dark);
	}
	// Handrail on the open front side and around the landing.
	const posts = 7;
	for (let i = 0; i <= posts; i++) {
		const x = x0 + ((run + 1.8) * i) / posts;
		const zb = z0 + Math.min(rise, (rise * (x - x0)) / run);
		b.box(x - 0.04, x + 0.04, y0 + 0.02, y0 + 0.1, zb, zb + 1.1, C.rail);
	}
	b.rod([x0, y0 + 0.06, z0 + 1.1], [x0 + run, y0 + 0.06, z0 + rise + 1.1], 0.04, C.rail, 8);
	b.rod(
		[x0 + run, y0 + 0.06, z0 + rise + 1.1],
		[x0 + run + 1.8, y0 + 0.06, z0 + rise + 1.1],
		0.04,
		C.rail,
		8
	);
	b.rod(
		[x0 + run + 1.8, y0 + 0.06, z0 + rise + 1.1],
		[x0 + run + 1.8, y1, z0 + rise + 1.1],
		0.04,
		C.rail,
		8
	);
}

export function th26(p: Partial<Th26> = {}, id = 'th-26'): LabScene {
	const q = { ...base, ...p };
	const b = new Builder();
	const z0 = q.plinthM;
	const s = q.cubeM;
	const sx = q.layout === 'row' ? s + 0.4 : s;
	const mx = sx + q.slabW;
	const mBack = q.layout === 'row' ? 0 : q.mintBack;
	const total = q.layout === 'two' ? sx + q.slabW : mx + q.mintW;
	// One speckled concrete plinth under the whole cluster.
	b.box(0, total, Math.min(0, q.slabFront), q.cubeD, 0, z0, C.concrete);
	const top = pinkCube(b, q, z0, 0);
	if (q.details) penthouse(b, q, top + 0.35, 0);
	navySlab(b, q, z0, sx);
	if (q.layout !== 'two') mint(b, q, z0, mx, mBack);
	if (q.stair !== 'none' && q.layout !== 'two') stair(b, q, z0, mx + q.mintW, mBack);
	return {
		id,
		title: 'Straight stair on a plinth',
		drawables: b.parts,
		camera: { bearing: q.bearing, elevation: 0.58, fill: 0.9, zoom: q.zoom },
		focus: b.bounds(1)
	};
}

export const th26Variants: Record<string, Partial<Th26>> = {
	v1a: { details: false, stair: 'none', zoom: 1, stairRise: 3.6, stairRun: 5 },
	v1b: { details: false, zoom: 1, stairRise: 3.6, stairRun: 5 },
	v1c: { zoom: 1, stairRise: 3.6, stairRun: 5 },
	v1d: { slabH: 17, slabW: 3.2, mintBack: 2.5, stairRise: 4.2, zoom: 1, stairRun: 5 },
	v1e: { layout: 'row', stair: 'flight', zoom: 1, stairRise: 3.6, stairRun: 5 },
	v1f: {
		cubeM: 10,
		cubeH: 9.5,
		slabW: 3.4,
		slabD: 5,
		mintW: 3.2,
		bearing: -0.7,
		zoom: 1,
		stairRise: 3.6,
		stairRun: 5
	},
	// Round 2: parents v1c (balanced) and v1d (taller slab, deeper set-back).
	v2a: { zoom: 1.6 },
	v2b: { zoom: 1.6, slabH: 17, slabW: 3.6, mintBack: 2.5, stairRise: 4.4, stairRun: 7 },
	v2c: { zoom: 1.6, cubeD: 11, cubeH: 10.5, slabH: 16, mintW: 4.2, mintBack: 2, stairRun: 7.5 },
	v2d: { zoom: 1.6, slabFront: -1.2, slabH: 16.5, mintBack: 2.5, stairRun: 7 },
	// Round 3: parents v2a and v2c; the mint widens so its door and loggia read.
	v3a: { zoom: 1.25, mintW: 4.4, mintBack: 1.2 },
	v3b: { zoom: 1.25, cubeD: 11, cubeH: 10.5, slabH: 16, mintW: 4.6, mintBack: 1.4, stairRun: 7.5 },
	v3c: { zoom: 1.25, mintW: 4.4, mintBack: 1.2, slabH: 16.5, stairRise: 4.4, bearing: -0.88 },
	v3d: { zoom: 1.25, layout: 'row', mintW: 4.4, stairRun: 7.5 },
	// Final: v3a framed whole with the plinth in view.
	v4a: { mintW: 4.4, mintBack: 1.2 }
};
