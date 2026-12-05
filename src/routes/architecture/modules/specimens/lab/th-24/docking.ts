import type { SpecimenBody, SpecimenPiece } from '../../specimen';
import { block, disc, gridUnits, ring, th24Grid, th24Tones, type Th24Anchor, type Th24Grid, type Th24Part } from './kit';

/** Parameters of the docking segment: where the core runs, whether a stub core is drawn (off
 * when Round 2 docks onto the spindle) and the storey (fractional) each docked mass starts at,
 * counted from the anchor's base. Screen sides under the study camera: -x front-left, -y
 * front-right, +y back-left, +x back-right. */
export type DockingOptions = Th24Anchor &
	Readonly<{
		stubStoreys?: number;
		stub?: boolean;
		terrace?: number;
		sageBox?: number;
		balcony?: number;
		wing?: number;
		slab?: number;
		cantilever?: number;
		grid?: Th24Grid;
	}>;

type Pt = [number, number];
const deckM = 0.55;
const deckTopM = 0.12;
const deckStepM = 1.7;
const parapetM = 0.12;

/** Three stacked olive decks wrapping the core's front-left and front corner, each open around a
 * recessed square court, with a moss skin, dark planter strips along their open edges and
 * foliage tufts in the court (reference: layered green terrace). */
function terraceDecks(ox: number, oy: number, z0: number): SpecimenPiece[] {
	const { olive, oliveDark, moss, planting } = th24Tones;
	return [0, 1, 2].flatMap((k) => {
		const z = z0 + k * deckStepM;
		const grow = (2 - k) * 0.6;
		const [x0, y0, x1, y1] = [ox - 7.5 - grow, oy - 4 - grow, ox + 3.5 + grow * 0.5, oy + 5.5];
		const hole = [ox - 5.2, oy - 2.4, ox - 2.4, oy + 0.4] as const;
		const top = z + deckM + deckTopM;
		const tufts = [
			[ox - 4.5, oy - 1.7],
			[ox - 3.1, oy - 0.4],
			[ox - 4.2, oy - 0.2]
		].map(([cx, cy], n) => ({
			id: `dock/deck-${k}-tuft-${n}`,
			polygon: disc(cx, cy, 0.55 + 0.15 * ((n + k) % 2), 10),
			base: z - 0.6,
			top: z + 0.4 + 0.25 * n,
			tone: n % 2 ? moss : planting
		}));
		return [
			...ring(`dock/deck-${k}`, [x0, y0, x1, y1], hole, z, z + deckM, k % 2 ? oliveDark : olive),
			...ring(`dock/deck-${k}-top`, [x0, y0, x1, y1], hole, z + deckM, top, moss),
			block(`dock/deck-${k}-bed-w`, [x0 + 0.35, y0 + 0.35, x0 + 1.05, y1 - 0.6], top, top + 0.45, planting),
			block(`dock/deck-${k}-bed-s`, [x0 + 1.05, y0 + 0.35, x1 - 0.5, y0 + 1.05], top, top + 0.45, planting),
			block(`dock/deck-${k}-lip`, [x0 - 0.05, y0 - 0.05, x1 + 0.05, y0 + 0.08], z + deckM - 0.12, top + 0.25, olive),
			...tufts
		];
	});
}

/** A sage box cantilevered to the front-right with a chamfered, forward-raked nose. */
function sageBox(ox: number, oy: number, z0: number): SpecimenPiece[] {
	const { sage, moss } = th24Tones;
	const plan: Pt[] = [
		[ox + 2.5, oy - 4],
		[ox + 5, oy - 7],
		[ox + 10.5, oy - 6],
		[ox + 11, oy + 0.5],
		[ox + 8, oy + 2.5],
		[ox + 2.5, oy + 2.5]
	];
	const nose: Pt[] = [
		[ox + 5, oy - 7],
		[ox + 10.5, oy - 6],
		[ox + 11, oy + 0.5],
		[ox + 12.5, oy - 1.8],
		[ox + 12, oy - 7.2]
	];
	return [
		{ id: 'dock/sage-box', polygon: plan, base: z0, top: z0 + 4.5, tone: sage },
		{ id: 'dock/sage-nose', polygon: nose, base: z0 + 1.2, top: z0 + 4.5, tone: sage },
		block('dock/sage-roof', [ox + 2.5, oy - 2.2, ox + 9.5, oy + 2.5], z0 + 4.5, z0 + 4.65, moss)
	];
}

/** Terrace 2: a moss-floored deck wrapping the core's front, a sea-green glass parapet room
 * with dark mullions at its corners and along its faces, and a planter strip behind the glass. */
function glassBalcony(ox: number, oy: number, z0: number): SpecimenPiece[] {
	const { olive, moss, planting, glassGreen, ink } = th24Tones;
	const [x0, y0, x1, y1] = [ox - 5.5, oy - 2.4, ox + 0.5, oy + 3];
	const glassTop = z0 + 0.6 + 2.2;
	const post = (k: number, x: number, y: number) => block(`dock/balcony-post-${k}`, [x - 0.07, y - 0.07, x + 0.07, y + 0.07], z0 + 0.6, glassTop, ink);
	const posts: [number, number][] = [
		[x0, y0],
		[x1, y0],
		[x0, y1],
		[x0, (y0 + y1) / 2],
		[(x0 + x1) / 2, y0],
		[x0 + 1.5, y0],
		[x0, y0 + 1.3]
	];
	return [
		block('dock/balcony-slab', [x0 - 0.2, y0 - 0.2, x1, y1], z0 - 0.3, z0 + 0.45, olive),
		block('dock/balcony-deck', [x0, y0, x1, y1], z0 + 0.45, z0 + 0.6, moss),
		block('dock/balcony-bed', [x0 + 0.3, y0 + 0.3, x0 + 0.9, y1 - 0.4], z0 + 0.6, z0 + 1.1, planting),
		block('dock/balcony-glass', [x0, y0, x1, y1], z0 + 0.6, glassTop, glassGreen, true),
		block('dock/balcony-cap', [x0 - 0.1, y0 - 0.1, x1, y1], glassTop, glassTop + 0.25, olive),
		...posts.map(([x, y], k) => post(k, x, y))
	];
}

/** A butter wing to the back-left whose underside curves back toward the core in thin slices:
 * a quarter-round chamfer from the deep root at the core to the shallow tip. */
function lemonWing(ox: number, oy: number, z0: number): SpecimenPiece[] {
	const { yellow } = th24Tones;
	const slices = 9;
	const depthM = 4.2;
	const reachM = 7;
	const rootM = 2;
	const pieces = Array.from({ length: slices }, (_, k) => {
		const b = (k * depthM) / slices;
		const t = ((k + 1) * depthM) / slices;
		const u = 1 - (k + 1) / slices;
		const reach = rootM + (reachM - rootM) * Math.sqrt(1 - u * u);
		return block(`dock/wing-${k}`, [ox + 0.5 - reach, oy + 3.5, ox + 0.5, oy + 8.5], z0 + b, z0 + t + 0.01, yellow);
	});
	return [...pieces, block('dock/wing-top', [ox - 6.5, oy + 3.5, ox + 0.5, oy + 8.5], z0 + depthM, z0 + 6.2, yellow)];
}

/** A big butter slab in two stepped tiers pulled forward over the core's front-right face, a
 * dark groove between the tiers, a roof court cut into the upper tier and a round dish balcony
 * cantilevered beneath its front edge. */
function steppedSlab(ox: number, oy: number, z0: number): SpecimenPiece[] {
	const { yellow, ochre, seam, white, ink } = th24Tones;
	return [
		block('dock/slab-low', [ox + 2, oy - 6.5, ox + 14.5, oy + 2.5], z0, z0 + 2.3, yellow),
		block('dock/slab-groove', [ox + 2.3, oy - 6.2, ox + 14.2, oy + 2.2], z0 + 2.3, z0 + 2.55, seam),
		...ring('dock/slab-high', [ox + 2.4, oy - 6, ox + 13.7, oy + 2.2], [ox + 8.5, oy - 4.2, ox + 11.5, oy - 1.6], z0 + 2.55, z0 + 5, ochre),
		block('dock/slab-court', [ox + 8.5, oy - 4.2, ox + 11.5, oy - 1.6], z0 + 2.55, z0 + 2.7, seam),
		{ id: 'dock/dish', polygon: disc(ox + 6.5, oy - 7.6, 2.1), base: z0 - 1.5, top: z0 - 1.15, tone: white },
		{ id: 'dock/dish-rim', polygon: disc(ox + 6.5, oy - 7.6, 1.5), base: z0 - 1.15, top: z0 - 0.95, tone: white },
		block('dock/dish-arm', [ox + 6.3, oy - 6.6, ox + 6.7, oy - 5.4], z0 - 1.5, z0, ink)
	];
}

/** A butter box floating far out to the upper-left with panel seams on its two front faces,
 * joined to the core by a sea-glass link, a rose elevated walkway along the core's front-left
 * face and a smooth slate ramp sloping beneath it. */
function cantileverBox(ox: number, oy: number, z0: number): SpecimenPiece[] {
	const { yellow, glass, path, seam, ramp: rampTone } = th24Tones;
	const [bx0, by0, bx1, by1] = [ox - 12, oy + 1, ox - 7, oy + 10];
	const steps = 16;
	const ramp = Array.from({ length: steps }, (_, k) => {
		const run = 7 / steps;
		const drop = 4 / steps;
		return block(`dock/ramp-${k}`, [ox - 7 + k * run, oy + 0.6, ox - 7 + (k + 1.3) * run, oy + 2.2], z0 - 0.7 - (k + 1) * drop, z0 - 0.45 - k * drop, rampTone);
	});
	const seamM = 0.07;
	const vertical = (id: string, y: number, b: number, t: number) =>
		block(`dock/box-seam-${id}`, [bx0 - seamM, y - 0.04, bx0, y + 0.04], z0 + b, z0 + t, seam);
	const horizontal = (id: string, y0: number, y1: number, z: number) =>
		block(`dock/box-seam-${id}`, [bx0 - seamM, y0, bx0, y1], z0 + z - 0.04, z0 + z + 0.04, seam);
	return [
		block('dock/box', [bx0, by0, bx1, by1], z0, z0 + 6.5, yellow),
		horizontal('mid', by0, by1, 3.25),
		horizontal('a', by0 + 3, by0 + 6, 1.6),
		horizontal('b', by0 + 3, by0 + 6, 4.9),
		vertical('v1', by0 + 3, 0, 6.5),
		vertical('v2', by0 + 6, 0, 6.5),
		block('dock/box-seam-front', [bx0, by0 - seamM, bx1, by0], z0 + 3.21, z0 + 3.29, seam),
		block('dock/box-seam-front-v', [bx0 + 2.5 - 0.04, by0 - seamM, bx0 + 2.5 + 0.04, by0], z0, z0 + 6.5, seam),
		block('dock/link', [bx1, oy + 2.5, ox + 0.2, oy + 7], z0 + 0.5, z0 + 5.5, glass, true),
		block('dock/walk', [bx1, oy - 0.2, ox + 0.1, oy + 1.4], z0 + 1.5, z0 + 1.8, path),
		block('dock/walk-face', [ox - 1.6, oy - 1.6, ox, oy + 5], z0 + 1.5, z0 + 1.8, path),
		...ramp
	];
}

/** Segment 2, docked masses: each one docks sideways onto a different face of the core and
 * overhangs the ground, stacked so the silhouette turns around the spindle as it climbs. */
export function buildDocking({
	at,
	base,
	stubStoreys = 12,
	stub = true,
	terrace = 2,
	sageBox: sage = 3.5,
	balcony = 5.2,
	wing = 4.4,
	slab = 6.9,
	cantilever = 8.6,
	grid = th24Grid
}: DockingOptions): Th24Part {
	const { x, z } = gridUnits(grid);
	const [i, j] = at;
	const [ox, oy] = [x(i), x(j)];
	const lift = (offset: number) => z(base + offset);
	const bodies: SpecimenBody[] = stub
		? [{ module: 'core', x: [i, i], y: [j, j], levels: [base, base + stubStoreys - 1] }]
		: [];
	return {
		bodies,
		pieces: [
			...terraceDecks(ox, oy, lift(terrace)),
			...sageBox(ox, oy, lift(sage)),
			...glassBalcony(ox, oy, lift(balcony)),
			...lemonWing(ox, oy, lift(wing)),
			...steppedSlab(ox, oy, lift(slab)),
			...cantileverBox(ox, oy, lift(cantilever))
		],
		tones: stub ? { core: th24Tones.core } : {}
	};
}
