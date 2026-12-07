// th-19: monochrome architectural print. Warm-white carved monolith, Prussian-blue shadow interiors,
// tall arches, deep court, 3x3 openings, L balcony, pitched roof notch, hollow cube on a post.
import { archProfile, Build, deg, extrude, type LabHouse, type Tone, type V3 } from './kit';

export type Th19 = {
	bearing: number;
	elevation: number;
	zoom: number;
	slabH: number;
	rightH: number;
	courtDepth: number;
	archW: number;
	arches: boolean;
	blueFaces: boolean;
	grid: boolean;
	balcony: boolean;
	roof: boolean;
	cube: boolean;
	stair: boolean;
	sideBox: boolean;
	passage: boolean;
	ink: number;
	wild: boolean;
	flat: boolean;
	hatch: number;
	recess: number;
};

export const th19Base: Th19 = {
	bearing: 45,
	elevation: 30,
	zoom: 1,
	slabH: 22,
	rightH: 17,
	courtDepth: 5,
	archW: 2.2,
	arches: true,
	blueFaces: true,
	grid: true,
	balcony: true,
	roof: true,
	cube: true,
	stair: true,
	sideBox: true,
	passage: true,
	ink: 1.4,
	wild: false,
	flat: false,
	hatch: 0,
	recess: -6
};

type Face = '+x' | '-y';

function mm(
	b: Build,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	tone: Tone = 'paper'
) {
	b.box(tone, [(x0 + x1) / 2, (y0 + y1) / 2, z0], [x1 - x0, y1 - y0, z1 - z0]);
}

/** Arch opening painted on a face: blue arch with a white reveal frame on its left side. */
function arch(
	b: Build,
	face: Face,
	at: number,
	u: number,
	z: number,
	w: number,
	h: number,
	tone: Tone = 'prussian'
) {
	const prof = archProfile(w, h);
	if (face === '+x') extrude(b, tone, prof, [at + 0.02, u, z], [0, 1, 0], [0, 0, 1], [0.06, 0, 0]);
	else extrude(b, tone, prof, [u, at - 0.02, z], [1, 0, 0], [0, 0, 1], [0, -0.06, 0]);
	// reveal: a narrow white jamb visible inside the opening
	const j = Math.min(0.45, w * 0.22);
	const jamb = archProfile(j * 2, h).filter(([pu]) => pu <= j + 1e-6);
	void jamb;
	if (face === '+x') b.box('paper', [at + 0.06, u + j / 2, z], [0.06, j, h - w / 2]);
	else b.box('paper', [u + j / 2, at - 0.06, z], [j, 0.06, h - w / 2]);
}

function rect(
	b: Build,
	face: Face,
	at: number,
	u0: number,
	u1: number,
	z0: number,
	z1: number,
	tone: Tone = 'prussian'
) {
	if (face === '+x') b.box(tone, [at + 0.04, (u0 + u1) / 2, z0], [0.08, u1 - u0, z1 - z0]);
	else b.box(tone, [(u0 + u1) / 2, at - 0.04, z0], [u1 - u0, 0.08, z1 - z0]);
}

function stair(b: Build, [x, y, z]: V3, n: number, run: number, rise: number, w: number) {
	for (let i = 0; i < n; i++) b.box('paper', [x, y + i * run, z], [w, run, (i + 1) * rise]);
}

export function buildTh19(p: Th19): LabHouse {
	const b = new Build();
	b.ink = { color: '--lab-prussianInk', width: p.ink, opacity: 1, hidden: 0 };
	b.look = { ...(p.flat ? { flat: true } : {}), ...(p.hatch ? { hatch: p.hatch } : {}) };
	const blue: Tone = p.blueFaces ? 'prussian' : 'paper';

	// Tall left slab with a small window and a tall arch on its +x face.
	mm(b, -6, -4, -1, 7, 0, p.slabH);
	rect(b, '-y', -1, -5.6, -5.1, p.slabH - 3, p.slabH - 2.4);
	if (p.arches) arch(b, '+x', -4, 3.2, p.slabH - 10, p.archW, 5);
	if (p.roof) {
		// Pitched roof notch: gable house on the back end of the slab top.
		const z = p.slabH;
		extrude(
			b,
			'paper',
			[
				[0, 0],
				[3.2, 0],
				[1.6, 2]
			],
			[-6.6, 3, z],
			[1, 0, 0],
			[0, 0, 1],
			[0, 4, 0]
		);
		extrude(
			b,
			'prussian',
			[
				[0, 0],
				[2.2, 0],
				[1.1, 1.3]
			],
			[-6.1, 2.96, z],
			[1, 0, 0],
			[0, 0, 1],
			[0, 0.06, 0]
		);
	}

	// Back-right block with an arch on its -y face; blue inner side.
	mm(b, 3, 8, 3, 7, 0, p.rightH);
	if (p.arches) arch(b, '-y', 3, 4.6, p.rightH - 6.5, p.archW, 4.5);
	mm(b, 3, 8, 3, 3.3, p.rightH, p.rightH + 0.6);

	// Central court mass: blue back wall with three small windows and an arch into the court.
	const cz = p.rightH - 6;
	mm(b, -4, 3, 3, 7, 0, cz + 2.5);
	rect(b, '-y', 3, -2, 2.6, cz - 3, cz + 2.5, blue);
	for (let i = 0; i < 3; i++)
		rect(b, '-y', 2.92, -1.4 + i * 1.3, -0.9 + i * 1.3, cz + 1, cz + 1.5, 'paper');
	if (p.arches) arch(b, '-y', 2.9, 0.2, cz - 3, 1.4, 2.8, 'paper');

	// Court floor and its low parapet ring (L-balcony around the court).
	mm(b, -4, 3, -1, 3, 0, cz - 3);
	if (p.balcony) {
		mm(b, -2, 3, -1, -0.5, cz - 3, cz - 2.4);
		mm(b, 2.5, 3, -1, 3, cz - 3, cz - 2.4);
		mm(b, 3, 8, -0.6, 0.6, cz - 1, cz - 0.4);
	}

	// Front-left arch box over the court corner.
	mm(b, -4, -1, -3, 0, cz - 3, cz + 1.5);
	if (p.arches) arch(b, '+x', -1, -2.2, cz - 3, 1.5, 3);
	rect(b, '-y', -3, -3.95, -3.2, cz - 3, cz + 1.5, 'prussian');

	// Lower front mass: deep blue shadow face below the court with a 3x3 grid of openings.
	mm(b, -4, 3, -6, -1, 0, cz - 3);
	rect(b, '-y', -6, -3.2, 3, 2, cz - 3, blue);
	const rc = p.recess;
	if (p.grid && rc > -5.5) {
		// Blue recessed face between the lower mass and the right block, punched by a 3x3 grid.
		rect(b, '+x', 3, -6, rc, 0, cz - 3, 'prussian');
		const cw = (rc + 6) / 3;
		for (let i = 0; i < 3; i++)
			for (let j = 0; j < 3; j++)
				rect(
					b,
					'+x',
					3.05,
					-6 + cw * (i + 0.3),
					-6 + cw * (i + 0.7),
					1 + j * ((cz - 5) / 3),
					1 + j * ((cz - 5) / 3) + cw * 0.4,
					'paper'
				);
	}

	// Right lower block with the tall passage on its +x face.
	mm(b, 3, 8, rc, 3, 0, cz - 1);
	const pu = rc + 1.2;
	if (p.passage) rect(b, '+x', 8, pu, pu + 1.7, 0, cz - 3, 'prussian');
	if (p.passage) b.box('paper', [8.12, pu + 0.15, 0], [0.06, 0.3, cz - 3]);

	// Small cantilevered box on the left flank.
	if (p.sideBox) {
		mm(b, -9, -6, -2, 1, cz - 4, cz - 0.5);
		rect(b, '+x', -6.05, -1.6, 0.6, cz - 4, cz - 1.2, 'prussian');
		rect(b, '-y', -2, -8.3, -7.6, cz - 2, cz - 1.4, 'prussian');
	}

	// Entry stair climbing to the court underpass.
	if (p.stair) {
		mm(b, -6, -4, -9, -6, 0, 2.8, 'paper');
		stair(b, [-3, -12, 0], 7, 0.6, 0.4, 1.4);
		rect(b, '-y', -6, -3.8, -1, 2, 5.5, 'prussian');
	}

	// Small hollow cube perched on a thin post.
	if (p.cube) {
		const z = p.rightH + 1.5;
		mm(b, -0.15, 0.15, 4.85, 5.15, cz + 2.5, z);
		const s = 2.4;
		const t = 0.25;
		mm(b, -s / 2, s / 2, 5 - s / 2, 5 + s / 2, z, z + t);
		mm(b, -s / 2, s / 2, 5 - s / 2, 5 + s / 2, z + s - t, z + s);
		mm(b, -s / 2, -s / 2 + t, 5 - s / 2, 5 + s / 2, z, z + s, 'prussian');
		mm(b, s / 2 - t, s / 2, 5 - s / 2, 5 + s / 2, z, z + s);
		mm(b, -s / 2, s / 2, 5 + s / 2 - t, 5 + s / 2, z, z + s, 'prussian');
	}

	if (p.wild) {
		// Second arch tier: a bridge wall with three arches spanning slab and right block.
		mm(b, -4, 3, 6, 7, p.rightH, p.rightH + 4);
		for (let i = 0; i < 3; i++) arch(b, '-y', 6, -3.3 + i * 2.2, p.rightH, 1.4, 3);
	}

	return {
		drawables: b.parts,
		title: 'th-19 carved print monolith',
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}
