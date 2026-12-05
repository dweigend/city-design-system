import type { SpecimenBody, SpecimenPiece, SpecimenStair } from '../../specimen';

/** Lab kit for th-24: grid units, palette and plan helpers shared by the three segments.
 * Bodies count plan cells and storeys; pieces are free prisms in meters. */

/** Cell size and storey height every segment of th-24 is built on. */
export type Th24Grid = Readonly<{ cellSizeM: number; levelHeightM: number }>;

/** Where a segment stands: the plan cell of its core's -x/-y corner and its first storey. */
export type Th24Anchor = Readonly<{ at: readonly [number, number]; base: number }>;

/** What one segment contributes: grid bodies, free pieces, tones per module and an optional
 * external stair. Parts merge into one specimen, so Round 2 can assemble the whole house. */
export type Th24Part = Readonly<{
	bodies: readonly SpecimenBody[];
	pieces: readonly SpecimenPiece[];
	tones: Readonly<Record<string, `--${string}`>>;
	stair?: SpecimenStair;
}>;

/** The grid of the reference: one 5 m core module (the terrain grid snaps cells to 5 m) and
 * 3 m storeys. */
export const th24Grid: Th24Grid = { cellSizeM: 5, levelHeightM: 3 };

/** Muted model finishes read off the reference (custom `--th24-*` tokens in app.css): slate-navy
 * core, butter-ochre slabs, olive terraces with moss planting, sage box, dusty rose walkways,
 * ivory plinth and sea-glass shafts. */
export const th24Tones = {
	core: '--th24-navy',
	slate: '--th24-slate',
	ramp: '--th24-ramp',
	yellow: '--th24-butter',
	ochre: '--th24-ochre',
	seam: '--th24-seam',
	olive: '--th24-olive',
	oliveDark: '--th24-olive-dark',
	moss: '--th24-moss',
	planting: '--th24-planting',
	sage: '--th24-sage',
	deck: '--th24-moss',
	path: '--th24-rose',
	tread: '--th24-terracotta',
	stringer: '--th24-stringer',
	base: '--th24-base',
	white: '--th24-ivory',
	ink: '--th24-mullion',
	glass: '--th24-glass',
	glassGreen: '--th24-glass-green',
	trunk: '--th24-trunk',
	leaf: '--th24-leaf'
} as const satisfies Record<string, `--${string}`>;

type Rect = readonly [number, number, number, number];
type Tone = `--${string}`;

/** A counterclockwise rectangle [x0, y0, x1, y1] in meters. */
export function rectangle([x0, y0, x1, y1]: Rect): [number, number][] {
	return [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1]
	];
}

/** A counterclockwise regular polygon approximating a disc. */
export function disc(cx: number, cy: number, r: number, sides = 20): [number, number][] {
	return Array.from({ length: sides }, (_, k) => {
		const a = (2 * Math.PI * k) / sides;
		return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
	});
}

/** A solid box piece over a plan rectangle. */
export function block(id: string, rect: Rect, base: number, top: number, tone: Tone, glass = false) {
	return { id, polygon: rectangle(rect), base, top, tone, ...(glass && { glass }) };
}

type Side = '-x' | '+x' | '-y' | '+y';

/** Thin walls around a plan rectangle, leaving the named sides open: an open-top courtyard room. */
export function walls(
	id: string,
	[x0, y0, x1, y1]: Rect,
	base: number,
	top: number,
	thickness: number,
	tone: Tone,
	open: readonly Side[] = []
): SpecimenPiece[] {
	const t = thickness;
	const sides: Record<Side, Rect> = {
		'-y': [x0, y0, x1, y0 + t],
		'+y': [x0, y1 - t, x1, y1],
		'-x': [x0, y0 + t, x0 + t, y1 - t],
		'+x': [x1 - t, y0 + t, x1, y1 - t]
	};
	return (Object.keys(sides) as Side[])
		.filter((side) => !open.includes(side))
		.map((side) => block(`${id}/${side}`, sides[side], base, top, tone));
}

/** A flat ring around a rectangular hole: a deck with an atrium cut out. */
export function ring(
	id: string,
	[x0, y0, x1, y1]: Rect,
	[h0, k0, h1, k1]: Rect,
	base: number,
	top: number,
	tone: Tone
): SpecimenPiece[] {
	return [
		block(`${id}/s`, [x0, y0, x1, k0], base, top, tone),
		block(`${id}/n`, [x0, k1, x1, y1], base, top, tone),
		block(`${id}/w`, [x0, k0, h0, k1], base, top, tone),
		block(`${id}/e`, [h1, k0, x1, k1], base, top, tone)
	];
}

/** Meters of a plan cell edge and a storey floor on the grid. */
export function gridUnits({ cellSizeM, levelHeightM }: Th24Grid) {
	return { x: (i: number) => i * cellSizeM, z: (level: number) => level * levelHeightM };
}

/** Merges segment parts into one: bodies, pieces and tones concatenate; the last stair wins. */
export function mergeParts(...parts: readonly Th24Part[]): Th24Part {
	const stair = parts.findLast((part) => part.stair)?.stair;
	return {
		bodies: parts.flatMap((part) => part.bodies),
		pieces: parts.flatMap((part) => part.pieces),
		tones: Object.assign({}, ...parts.map((part) => part.tones)),
		...(stair && { stair })
	};
}

/** A stylised model tree: a thin trunk under a stack of discs tapering to a teardrop canopy. */
export function tree(id: string, cx: number, cy: number, scale = 1): SpecimenPiece[] {
	const t = 0.12 * scale;
	const tiers: [number, number, number][] = [
		[1.6, 2.4, 0.75],
		[2.4, 3.3, 1.15],
		[3.3, 4.2, 1.2],
		[4.2, 4.9, 0.95],
		[4.9, 5.4, 0.6],
		[5.4, 5.7, 0.28]
	];
	return [
		block(`${id}/trunk`, [cx - t, cy - t, cx + t, cy + t], 0, 4.6 * scale, th24Tones.trunk),
		...tiers.map(([b, top, r], k) => ({
			id: `${id}/leaf-${k}`,
			polygon: disc(cx, cy, r * scale, 14),
			base: b * scale,
			top: top * scale,
			tone: th24Tones.leaf
		}))
	];
}
