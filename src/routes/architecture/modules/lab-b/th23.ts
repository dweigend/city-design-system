// th-23: cyan/slate core with a mint light strip, stepped green terraces, green roof slab,
// terracotta stairs, yellow volume and a clear void cube. No pool (David's decision).
import { Build, deg, type LabHouse, type V3 } from './kit';

export type Th23 = {
	bearing: number;
	elevation: number;
	coreH: number;
	steps: number;
	slab: number;
	stairs: boolean;
	yellowBlock: boolean;
	voidCube: boolean;
	walls: boolean;
	coreW: number;
	zoom: number;
	split: boolean;
	voidS: number;
	ring: boolean;
	room: number;
	hole: boolean;
};

export const th23Base: Th23 = {
	bearing: 45,
	elevation: 30,
	coreH: 36,
	steps: 4,
	slab: 10,
	stairs: true,
	yellowBlock: true,
	voidCube: true,
	walls: true,
	coreW: 3,
	zoom: 1.2,
	split: false,
	voidS: 5,
	ring: false,
	room: 1,
	hole: false
};

export function buildTh23(p: Th23): LabHouse {
	const b = new Build();
	b.box('base', [0, 0, -0.5], [28, 28, 0.5]);
	if (p.walls) {
		const h = 2.6;
		const t = 0.35;
		const walls: [V3, V3][] = [
			[
				[2, -6, 0],
				[6, t, h]
			],
			[
				[5, -8, 0],
				[t, 4, h]
			],
			[
				[-1, -9, 0],
				[t, 6, h]
			],
			[
				[-4, -5, 0],
				[6, t, h]
			],
			[
				[-7, -7, 0],
				[t, 4, h]
			],
			[
				[1, -11, 0],
				[5, t, h]
			]
		];
		for (const [at, size] of walls) b.box('cream', at, size);
	}

	// Core: slate shaft, cyan top, cyan twin column and the mint light strip.
	const H = p.coreH;
	const K = p.coreW;
	const dx = p.split ? 2.6 : 0;
	b.box('slate', [dx, 0, 0], [K, K, H - 4]);
	b.box('cyan', [dx, 0, H - 4], [K + 0.4, K + 0.4, 5]);
	b.box('cyan', [-K * 0.75 - dx, 0.3, 0], [K * 0.5, K * 0.8, H - 7]);
	b.box('mint', [dx + K / 2 + 0.05, -K * 0.2, 2], [0.15, K * 0.22, H - 7]);
	b.box('mint', [dx - K * 0.2, -K / 2 - 0.05, 2], [K * 0.22, 0.15, H - 7]);
	b.box('mint', [-K * 0.75 - dx, -K * 0.4 + 0.3 - 0.05, 2], [K * 0.2, 0.15, H - 10]);

	// Stepped green terraces at the base, front-left of the core.
	for (let i = 0; i < p.steps; i++) {
		const s = 1 - i * 0.16;
		const cx = p.ring ? dx : -2.5 + i * 0.4;
		const cy = p.ring ? 0 : -2.5 + i * 0.4;
		const w = p.ring ? 15 * s : 11 * s;
		const d = p.ring ? 15 * s : 10 * s;
		b.box('olive', [cx, cy, 4 + i * 1.4], [w, d, 0.7]);
		b.box('sage', [cx, cy, 4.7 + i * 1.4], [w - 0.6, d - 0.6, 0.25]);
		if (p.hole && i === p.steps - 1)
			b.box('olive', [cx - w * 0.2, cy - d * 0.2, 4.95 + i * 1.4], [2.2, 2.2, 0.9]);
	}
	if (p.hole) {
		b.ring('olive', [6, -6, 4], 2.2, 0.5, 2.2, 4);
		b.box('sage', [6, -6, 4], [7, 7, 0.8]);
	}
	// Green box mid-right and the big cantilevered roof-terrace slab.
	b.box('olive', [4.5, -2, 12], [6 * p.room, 5 * p.room, 4]);
	b.box('glass', [5 + p.room, -3 - p.room, 12.2], [6.5 * p.room, 5.5 * p.room, 4.2], 0, 'glass');
	b.box('white', [5 + p.room, -3 - p.room, 12.2], [2.5, 1.2, 1.2]);
	b.box('yellow', [3, 0, 20.2], [p.slab - 1, 7.5, 1]);
	b.box('olive', [3.2, 0, 21.2], [p.slab, 8, 1.2]);
	b.box('sage', [3.2, 0, 22.4], [p.slab - 0.6, 7.6, 0.3]);
	b.box('olive', [1, -1, 26], [7, 6, 0.8]);

	// Terracotta stairs on the core faces.
	if (p.stairs) {
		const f = K / 2 + 0.65;
		b.zigzag('terracotta', [dx + f, 0.2, 7], 20, 'y', 3.6, 3.2, 1.2);
		b.zigzag('terracotta', [dx + 0.2, -f, 23.4], H - 2, 'x', 3.6, 3.2, 1.2);
		b.zigzag('terracotta', [dx + f, 0.6, 24], H - 5, 'y', 3.2, 3, 1.1);
	}

	// Yellow volumes on the left.
	if (p.yellowBlock) {
		b.box('yellow', [-9, -3, 0], [5, 5, 17]);
		b.box('yellow', [-6.5, 1, 22], [6, 5, 6]);
		b.box('glass', [-6.5, 1, 22.2], [5.4, 4.4, 5.6], 0, 'glass');
		b.box('cobalt', [-6.5, 1, 14], [1.4, 1.4, 8]);
	}

	// Clear void cube docked upper-right.
	if (p.voidCube) {
		const V = p.voidS;
		b.box('glass', [7.5, 6, 26], [V, V, V * 1.2], 0, 'glass');
		b.frame('slate', [7.5, 6, 26], [V, V], [26, 26 + V * 1.2], 0.12);
		b.box('glass', [7.5, 6, 27], [V * 0.45, V * 0.45, V * 0.45], 0, 'glass');
		b.frame('cobalt', [7.5, 6, 27], [V * 0.45, V * 0.45], [27, 27 + V * 0.45], 0.1);
		b.beam('glass', [1.7, 2, 26], [5, 4, 26], 1.2, 0.2, 'glass');
	}

	return {
		title: 'th-23 green terrace core',
		drawables: b.parts,
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.86, zoom: p.zoom }
	};
}
