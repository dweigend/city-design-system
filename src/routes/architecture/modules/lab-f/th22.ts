// th-22: strict cube-grid monolith. Pale tiled masses, carved abyss shaft, red-trimmed bridge,
// red diagonal stair, dark-sided cantilevered cubicles, mini cubes on red plinths.
import { Build, deg, lines, tileJoints, type LabHouse, type Tone, type V3 } from './kit';

export type Th22 = {
	bearing: number;
	elevation: number;
	zoom: number;
	cell: number;
	towerH: number;
	coreH: number;
	ledgeH: number;
	backH: number;
	rightH: number;
	shaft: number;
	joints: boolean;
	ink: boolean;
	stair: boolean;
	bridge: boolean;
	chimneys: boolean;
	cubicles: boolean;
	minis: boolean;
	topDeck: boolean;
	pillar: boolean;
	wild: boolean;
	rail: number;
	deep: boolean;
	drop: number;
};

export const th22Base: Th22 = {
	bearing: 45,
	elevation: 32,
	zoom: 1,
	cell: 1,
	towerH: 18,
	coreH: 9,
	ledgeH: 7,
	backH: 12,
	rightH: 11,
	shaft: 4,
	joints: true,
	ink: true,
	stair: true,
	bridge: true,
	chimneys: true,
	cubicles: true,
	minis: true,
	topDeck: true,
	pillar: true,
	wild: false,
	rail: 0.12,
	deep: false,
	drop: 0
};

type Ctx = { b: Build; seg: number[]; p: Th22 };

/** Tiled box from bottom centre. */
function blk(c: Ctx, at: V3, size: V3, tone: Tone = 'bone', tiles = true) {
	c.b.box(tone, at, size);
	if (tiles && c.p.joints) c.seg.push(...tileJoints(at, size, c.p.cell));
}

/** Box from min/max corners. */
function mm(
	c: Ctx,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	tone: Tone = 'bone',
	tiles = true
) {
	blk(c, [(x0 + x1) / 2, (y0 + y1) / 2, z0], [x1 - x0, y1 - y0, z1 - z0], tone, tiles);
}

/** Thin dark panel on a face: plane normal axis and offset. */
function panel(
	c: Ctx,
	face: '-y' | '+x' | '-x' | '+y',
	u0: number,
	u1: number,
	z0: number,
	z1: number,
	at: number,
	tone: Tone = 'abyss'
) {
	const t = 0.06;
	if (face === '-y' || face === '+y') {
		const y = face === '-y' ? at - t / 2 - 0.01 : at + t / 2 + 0.01;
		c.b.box(tone, [(u0 + u1) / 2, y, z0], [u1 - u0, t, z1 - z0]);
	} else {
		const x = face === '+x' ? at + t / 2 + 0.01 : at - t / 2 - 0.01;
		c.b.box(tone, [x, (u0 + u1) / 2, z0], [t, u1 - u0, z1 - z0]);
	}
}

/** Open-topped hollow cube shell with dark interior. */
function shell(
	c: Ctx,
	[x, y, z]: V3,
	s: number,
	h: number,
	t = 0.4,
	darkSide: '+x' | '-y' | null = null
) {
	const h2 = s / 2;
	mm(c, x - h2, x + h2, y - h2, y - h2 + t, z, z + h);
	mm(c, x - h2, x + h2, y + h2 - t, y + h2, z, z + h);
	mm(c, x - h2, x - h2 + t, y - h2 + t, y + h2 - t, z, z + h);
	mm(c, x + h2 - t, x + h2, y - h2 + t, y + h2 - t, z, z + h);
	c.b.box('abyss', [x, y, z + 0.05], [s - 2 * t, s - 2 * t, h - 0.3]);
	if (darkSide === '+x') c.b.box('abyss', [x + h2 + 0.04, y, z], [0.06, s, h]);
	if (darkSide === '-y') c.b.box('abyss', [x, y - h2 - 0.04, z], [s, 0.06, h]);
}

/** Straight stair with red rails along +x on the plane y = y0 (stair sits at y0 - w). */
function redStair(c: Ctx, x0: number, x1: number, z0: number, z1: number, y0: number, w = 1.4) {
	const { b } = c;
	const n = Math.round((z1 - z0) / 0.4);
	const run = (x1 - x0) / n;
	const yc = y0 - w / 2;
	for (let i = 0; i < n; i++)
		b.box('bone', [x0 + run * (i + 0.5), yc, z0 + (z1 - z0) * (i / n)], [run, w, (z1 - z0) / n]);
	b.beam('boneShade', [x0, yc, z0], [x1, yc, z1 - 0.4], w, 0.5);
	for (const s of [-1, 1]) {
		const yy = yc + (s * w) / 2;
		const r = c.p.rail;
		b.beam('signal', [x0, yy, z0 + 1.1], [x1, yy, z1 + 1.1], r, r);
		b.beam('signal', [x0, yy, z0 + 0.6], [x1, yy, z1 + 0.6], r * 0.6, r * 0.6);
		for (let i = 0; i <= 6; i++) {
			const f = i / 6;
			b.box('signal', [x0 + (x1 - x0) * f, yy, z0 + (z1 - z0) * f], [r * 0.7, r * 0.7, 1.1]);
		}
	}
	// landing with rail at the foot
	b.box('bone', [x0 - 1, yc, z0 - 0.3], [2, w, 0.3]);
	b.box('signal', [x0 - 2, yc - w / 2, z0], [0.08, 0.08, 1.1]);
	b.beam('signal', [x0 - 2, yc - w / 2, z0 + 1.1], [x0, yc - w / 2, z0 + 1.1], 0.1, 0.1);
}

function entryStair(c: Ctx, [x, y, z]: V3, rise: number, w: number, along: 'x' | 'y') {
	const n = Math.round(rise / 0.35);
	for (let i = 0; i < n; i++) {
		const f = i / n;
		if (along === 'y')
			c.b.box('bone', [x, y + f * n * 0.4, z], [w, n * 0.4 * (1 - f) + 0.4, (rise * (i + 1)) / n]);
		else
			c.b.box('bone', [x + f * n * 0.4, y, z], [n * 0.4 * (1 - f) + 0.4, w, (rise * (i + 1)) / n]);
	}
}

function redTrim(c: Ctx, x0: number, x1: number, y0: number, y1: number, z: number) {
	const t = 0.12;
	c.b.box('signal', [(x0 + x1) / 2, y0, z], [x1 - x0, t, t]);
	c.b.box('signal', [(x0 + x1) / 2, y1, z], [x1 - x0, t, t]);
	c.b.box('signal', [x0, (y0 + y1) / 2, z], [t, y1 - y0, t]);
	c.b.box('signal', [x1, (y0 + y1) / 2, z], [t, y1 - y0, t]);
}

function core(c: Ctx, dz = 0) {
	const { p } = c;
	const s = p.shaft;
	const L = p.ledgeH + dz;
	const H = p.coreH + dz;
	// Front wall (lowered ledge) with a carved lower passage.
	mm(c, -2, 1, -2, 0, dz, L);
	mm(c, 1 + 3, s + 2, -2, 0, dz, L);
	mm(c, 1, 4, -2, 0, dz + 4, L);
	panel(c, '-y', 1, 4, dz, dz + 4, -2);
	// Left and right walls of the shaft.
	mm(c, -2, 0, 0, s, dz, H);
	mm(c, s, s + 2, 0, s, dz, p.rightH + dz);
	// Back wall with 3x3 punched windows facing the shaft.
	mm(c, -2, s + 2, s, s + 2, dz, p.backH + dz);
	for (let i = 0; i < 3; i++)
		for (let j = 0; j < 3; j++)
			panel(
				c,
				'-y',
				0.6 + i * 1.2,
				1.3 + i * 1.2,
				H + 0.4 + j * 0.8 - 2.5,
				H + 0.9 + j * 0.8 - 2.5,
				s,
				'ink'
			);
	// Abyss: dark shaft floor and dark inner faces.
	c.b.box('abyss', [s / 2, s / 2, dz - 2], [s, s, 2.05]);
	panel(c, '+x', 0, s, dz, H - 0.01, 0);
	panel(c, '-y', 0, s, dz, H - 3, s);
	if (p.deep) {
		// The whole shaft reads as a black abyss: inner faces of front and right walls too.
		panel(c, '-x', 0, s, dz, p.rightH + dz - 0.01, s);
		panel(c, '+y', 0, s, dz, L - 0.5, 0);
	}
	// Red trim on the ledge (front wall top).
	if (p.bridge) {
		redTrim(c, -2, s + 2, -2, 0, L + 0.01);
		// Bridge over the shaft.
		c.b.box('bone', [s / 2, 1.5, L - 0.4], [s, 1.6, 0.4]);
		c.b.box('signal', [s / 2, 0.7, L], [s, 0.1, 0.1]);
		c.b.box('signal', [s / 2, 2.3, L], [s, 0.1, 0.1]);
		// Door cube with a red door.
		mm(c, -2, 0, -2, -0.2, L, L + 3);
		c.b.box('signal', [-1, -2.04, L], [0.9, 0.06, 2]);
	}
}

export function buildTh22(p: Th22): LabHouse {
	const b = new Build();
	if (p.ink) b.ink = { color: '--lab-ink', width: 1.3, opacity: 1, hidden: 0 };
	const c: Ctx = { b, seg: [], p };
	const s = p.shaft;

	// Tall left tower with a dark carved slot.
	mm(c, -6, -2, 0, 4, 0, p.towerH);
	panel(c, '+x', 0.6, 3.4, p.coreH + 1, p.towerH - 2, -2);
	panel(c, '-y', -4.6, -3.9, p.towerH - 4, p.towerH - 3.2, 0, 'ink');
	panel(c, '-y', -4.6, -3.9, p.towerH - 6, p.towerH - 5.2, 0, 'ink');
	mm(c, -6, -2, -2, 0, 0, p.coreH - 2);

	core(c);

	// Right block with brick base and the red diagonal stair.
	mm(c, s + 2, s + 6, -2, s + 2, 0, p.rightH);
	if (p.joints) c.seg.push(...tileJoints([s + 4, -2.5, 0], [3.6, 0.6, 3], 0.5, ['-y', '+x']));
	if (p.stair) redStair(c, s + 2.4, s + 6, 2, p.rightH - 1, -2);
	// Red-trimmed tiled terrace on the right wall.
	redTrim(c, s, s + 6, -2, s + 2, p.rightH + 0.01);

	if (p.chimneys) {
		shell(c, [s + 4.5, s + 0.5, p.rightH], 3, 3.5, 0.4, '+x');
		mm(c, s + 1, s + 6, s - 1.5, s - 1, p.rightH, p.rightH + 2.5);
		for (let i = 0; i < 3; i++)
			panel(
				c,
				'-y',
				s + 1.5 + i * 0.9,
				s + 1.9 + i * 0.9,
				p.rightH + 0.2,
				p.rightH + 2.2,
				s - 1.5,
				'ink'
			);
	}

	if (p.pillar) {
		mm(c, 0, 3, -6, -3, -p.drop, p.ledgeH);
		mm(c, 0, 3, -3, -2, p.ledgeH - 3, p.ledgeH);
	}

	if (p.cubicles) {
		shell(c, [-7.5, 0.5, 6], 3, 4, 0.4, '+x');
		c.b.box('bone', [-7.5, 0.5, 5.6], [3, 3, 0.4]);
		panel(c, '-y', -8.2, -7.6, 8, 8.6, -1, 'ink');
	}

	if (p.minis) {
		for (let i = 0; i < 3; i++)
			for (let j = 0; j < 2; j++) {
				const x = -5.2 + i * 1.3;
				const y = 0.9 + j * 1.6 + i * 0.2;
				b.box('signal', [x, y, p.towerH], [0.8, 0.8, 0.35]);
				b.box('bone', [x, y, p.towerH + 0.35], [0.12, 0.12, 0.5]);
				b.box('bone', [x, y, p.towerH + 0.85], [0.65, 0.65, 0.65]);
			}
	}

	if (p.topDeck) {
		const z = p.towerH - 3;
		mm(c, -2, s + 1, s - 1, s + 2, z, z + 1);
		// well on the back of the deck
		shell(c, [s - 0.5, s + 4, z], 3.4, 1.6, 0.5);
		mm(c, s - 2.2, s + 1.2, s + 2, s + 2.3, z, z + 1);
		// hanging dark cube under the deck
		shell(c, [s + 0.2, s - 0.6, z - 3], 2.4, 3, 0.25, '-y');
	}

	// Entry stair, front-left.
	entryStair(c, [-4, -6, 0], 2.5, 2, 'y');
	mm(c, -5, -2, -4.5, -2, 0, 2.5);

	if (p.wild) {
		// Escher echo: a second shaft ring stacked and turned on the tower top.
		const from = b.parts.length;
		core(c, p.towerH);
		void from;
	}

	lines(b, 'ink', c.seg, 1, 0.55);
	return {
		drawables: b.parts,
		title: 'th-22 cube-grid abyss',
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.9, zoom: p.zoom }
	};
}
