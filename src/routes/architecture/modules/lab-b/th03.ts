// th-03: staggered drums and boxes on piers, cabins linked by tubes, orange + cobalt ramps, teal frames.
import { Build, deg, type LabHouse } from './kit';

export type Th03 = {
	bearing: number;
	elevation: number;
	drumR: number;
	pier: number;
	rampW: number;
	cross: boolean;
	frames: boolean;
	tubes: boolean;
	hedges: boolean;
	tallCore: number;
	backCabin: boolean;
	orangeW: number;
	cobaltW: number;
	zoom: number;
	wild: boolean;
	open: boolean;
};

export const th03Base: Th03 = {
	bearing: 12,
	elevation: 24,
	drumR: 5,
	pier: 4,
	rampW: 2.6,
	cross: true,
	frames: true,
	tubes: true,
	hedges: true,
	tallCore: 16,
	backCabin: true,
	orangeW: 2.6,
	cobaltW: 2.1,
	zoom: 1,
	wild: false,
	open: false
};

function piers(b: Build, x: number, y: number, w: number, d: number, h: number) {
	for (const sx of [-1, 1])
		for (const sy of [-1, 1])
			b.box('concreteDark', [x + sx * (w / 2 - 0.6), y + sy * (d / 2 - 0.6), 0], [0.5, 0.5, h]);
}

export function buildTh03(p: Th03): LabHouse {
	const b = new Build();
	const P = p.pier;
	const R = p.drumR;

	// Left cluster: big drum on a stub, hedge crown, cabin with hopper.
	b.cyl('concreteDark', [-11, 4, 0], 1.4, P + 2);
	b.cyl('concrete', [-11, 4, P + 2], R, 6);
	if (p.hedges) b.ring('hedge', [-11, 4, P + 8], R - 0.3, 1.0, 1.2);
	b.box('concreteDark', [-11, 5, P + 8], [3, 3, 2]);
	b.cabin([-11, 5, P + 10], [5, 5, 4.5]);
	// Front-left concrete box on piers + wood box beside it.
	piers(b, -11, -3.5, 6, 5, P);
	b.box('concrete', [-11, -3.5, P], [6, 5, 5]);
	if (p.hedges) b.hedgeRim([-11, -3.5, P + 5], [4.6, 3.6]);
	piers(b, -5.5, -2.5, 5, 4, P);
	b.box('wood', [-5.5, -2.5, P], [5, 4, 4]);
	b.box('wood', [-14.5, 0, P - 1], [3, 5, 5]);
	if (p.hedges) b.hedge([-6, 2, P + 4], [3, 2]);

	// Central core with a cabin on top and a higher back cabin.
	if (p.wild) b.cyl('concrete', [0, 6, 0], 3.2, p.tallCore);
	else b.box('concrete', [0, 6, 0], [4, 4, p.tallCore]);
	if (!p.open) b.box('wood', [0, 3, 6], [5, 3, 3]);
	else b.box('wood', [0, 3.5, P + 6], [5, 2.5, 3]);
	b.cabin([0, 6, p.tallCore], [6.5, 5, 4.5]);
	if (p.backCabin) {
		b.box('concrete', [2, 11, 0], [3, 3, p.tallCore + 4.5]);
		b.cabin([2, 11, p.tallCore + 4.5], [7, 5, 4]);
		if (p.frames)
			b.frame('teal', [5.5, 11, p.tallCore + 4.5], [3, 5], [p.tallCore + 4.5, p.tallCore + 8.5]);
	}

	// Right cluster: drum with hedge crown and cabin, boxes, small front drum.
	b.cyl('concrete', [10.5, 6, 0], R * 0.85, P + 9);
	if (p.hedges) b.ring('hedge', [10.5, 6, P + 9], R * 0.85 - 0.3, 1.0, 1.2);
	b.cabin([11, 6.5, P + 9], [4.5, 4.5, 4]);
	piers(b, 7, 0, 6, 6, P + 2);
	b.box('concrete', [7, 0, P + 2], [6, 6, 5]);
	if (p.hedges) b.hedgeRim([6.5, 0.5, P + 7], [4, 3]);
	b.box('wood', [9.5, -3.5, P - 1], [5, 3, 4]);
	b.box('wood', [12.5, -2.5, P - 1], [3, 5, 8]);
	b.cyl('concrete', [9.5, -6, 0], 2, P + 5);
	if (p.hedges) b.hedge([9.5, -6, P + 5], [2, 2], 0.9);

	// Tubes between the three top cabins.
	if (p.tubes) {
		const zt = p.tallCore + 2.6;
		b.tube('tube', [-8.5, 5, zt], [-3.2, 6, zt], 0.6);
		b.tube('tube', [3.2, 6, zt], [8.7, 6.5, zt], 0.6);
	}

	// Orange crossing ramps and cobalt ramp + stair through the central gap.
	const W = p.orangeW;
	b.channel('orange', [-3.5, -3, P + 3], [6, 5, P + 8.5], W, W * 0.5);
	if (p.cross) b.channel('orange', [-0.5, 6.5, P + 8], [5.5, -5, P + 2.5], W, W * 0.5);
	const C = p.cobaltW;
	b.box('concreteDark', [-9, -13, 0], [0.8, 0.8, 2.2]);
	b.channel('cobalt', [-9.5, -13.5, 2.8], [1.5, 1.5, 5], C, C * 0.45);
	b.steps('cobalt', [-4.5, -9.5, 0.3], [2, -1, 4.6], C * 0.7);
	b.beam(
		'cobalt',
		[-4.5 - C * 0.45, -9.5 + C * 0.3, 1.1],
		[2 - C * 0.45, -1 + C * 0.3, 5.4],
		0.25,
		1.1
	);

	// Teal open balcony frames on both flanks.
	if (p.frames) {
		b.frame('teal', [-17.5, -1, 0], [3, 8], [P, P + 4, P + 8]);
		b.frame('teal', [16.5, -1, 0], [3.5, 9], [P, P + 4.5, P + 9]);
		b.box('wood', [16.5, -1, P], [3.3, 8.8, 0.3]);
		b.hedge([16.5, -4, P + 0.3], [3, 1.5], 0.8);
	}

	return {
		title: 'th-03 drums, ramps and frames',
		drawables: b.parts,
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.86, zoom: p.zoom }
	};
}
