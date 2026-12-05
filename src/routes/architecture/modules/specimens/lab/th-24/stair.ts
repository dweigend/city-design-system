import type { SpecimenFacing, SpecimenPiece, SpecimenStop } from '../../specimen';
import {
	block,
	disc,
	gridUnits,
	th24Grid,
	th24Tones,
	type Th24Anchor,
	type Th24Grid,
	type Th24Part
} from './kit';

/** Parameters of the stair segment: the core it climbs (cells along y and storeys), the facade
 * the stair hangs on, the storeys its landings meet, and whether a stub core is drawn. */
export type StairOptions = Th24Anchor &
	Readonly<{
		module?: string;
		depthCells?: number;
		stubStoreys?: number;
		stub?: boolean;
		facing?: Extract<SpecimenFacing, '+x' | '-x'>;
		landings?: readonly number[];
		walkways?: readonly number[];
		grid?: Th24Grid;
	}>;

const ledgeM = 0.3;
const walkwayReachM = 7;
const walkwayWidthM = 1.6;
const balconyRadiusM = 2.2;

/** Landings alternate between the two ends of the facade, so each flight runs its full length:
 * the zigzag of the reference. */
function zigzagStops(
	module: string,
	[i, j]: readonly [number, number],
	depthCells: number,
	facing: SpecimenFacing,
	landings: readonly number[]
): SpecimenStop[] {
	return landings.map((level, k) => ({
		module,
		cell: [i, k % 2 === 0 ? j : j + depthCells - 1],
		level,
		facing
	}));
}

/** A pink walkway reaching out of the core's -y face at a storey, ending in a round pink
 * balcony: the elevated paths of the reference. */
function walkway(k: number, x0: number, x1: number, y0: number, z: number): SpecimenPiece[] {
	const cx = (x0 + x1) / 2;
	const end = y0 - walkwayReachM;
	return [
		block(`walk/${k}`, [cx - walkwayWidthM / 2, end, cx + walkwayWidthM / 2, y0], z - ledgeM, z, th24Tones.path),
		{ id: `walk/${k}-balcony`, polygon: disc(cx, end, balconyRadiusM), base: z - ledgeM, top: z, tone: th24Tones.path }
	];
}

/** Segment 3, the external stair and its walkways: a zigzag stair (#205) climbs one long core
 * facade from landing to landing, and pink walkways with round balconies leave the core's
 * front at chosen storeys. */
export function buildStair({
	at,
	base,
	module = 'core',
	depthCells = 3,
	stubStoreys = 8,
	stub = true,
	facing = '-x',
	landings = [1, 2, 3, 4, 5, 6, 7],
	walkways = [3, 6],
	grid = th24Grid
}: StairOptions): Th24Part {
	const { x, z } = gridUnits(grid);
	const [i, j] = at;
	const levels = landings.map((offset) => base + offset);
	return {
		bodies: stub
			? [{ module, x: [i, i], y: [j, j + depthCells - 1], levels: [base, base + stubStoreys - 1] }]
			: [],
		pieces: walkways.flatMap((offset, k) => walkway(k, x(i), x(i + 1), x(j), z(base + offset))),
		tones: stub ? { [module]: th24Tones.core } : {},
		stair: {
			id: 'th-24-stair',
			figure: 'zigzag',
			widthM: 1.4,
			plinth: false,
			rail: true,
			tone: 'path',
			stops: zigzagStops(module, at, depthCells, facing, levels)
		}
	};
}

/** One switchback run of the wrapped stair: flights alternate between an inner and an outer
 * band along one core face, landings span both bands at each end. */
export type Switchback = Readonly<{
	id: string;
	axis: 'x' | 'y';
	span: readonly [number, number];
	inner: readonly [number, number];
	outer: readonly [number, number];
	z0: number;
	flights: number;
	riseM: number;
}>;

const landingM = 1.2;
const riserM = 0.18;
const treadDepthM = 0.3;
const landingSlabM = 0.25;

/** Plan rectangle of a band [a, b] across the face and a stretch [s, t] along it. */
function across(axis: 'x' | 'y', [a, b]: readonly [number, number], s: number, t: number) {
	return (axis === 'x' ? [s, a, t, b] : [a, s, b, t]) as [number, number, number, number];
}

const stringerM = 0.14;
const balustradeM = 0.85;

/** Stepped terracotta treads with solid stringer-balustrades on the front edge of each band,
 * and rose landings, of one switchback run, free pieces in meters. */
export function switchback({ id, axis, span: [s0, s1], inner, outer, z0, flights, riseM }: Switchback): SpecimenPiece[] {
	const { path: tone, tread, stringer } = th24Tones;
	const both = [Math.min(inner[0], outer[0]), Math.max(inner[1], outer[1])] as const;
	const risers = Math.ceil(riseM / riserM);
	const going = (s1 - s0 - 2 * landingM) / risers;
	const pieces: SpecimenPiece[] = [block(`${id}/landing-start`, across(axis, both, s0, s0 + landingM), z0 - landingSlabM, z0, tone)];
	for (let k = 0; k < flights; k++) {
		const forward = k % 2 === 0;
		const band = forward ? inner : outer;
		const zStart = z0 + k * riseM;
		for (let r = 0; r < risers; r++) {
			const top = zStart + ((r + 1) * riseM) / risers;
			const a = forward ? s0 + landingM + r * going : s1 - landingM - (r + 1) * going;
			pieces.push(block(`${id}/f${k}/t${r}`, across(axis, band, a, a + going), top - treadDepthM, top, tread));
			const edge = [band[0], band[0] + stringerM] as const;
			pieces.push(block(`${id}/f${k}/s${r}`, across(axis, edge, a, a + going), top - treadDepthM - 0.2, top + balustradeM, stringer));
		}
		const end = forward ? [s1 - landingM, s1] : [s0, s0 + landingM];
		const zTop = zStart + riseM;
		pieces.push(block(`${id}/landing-${k}`, across(axis, both, end[0], end[1]), zTop - landingSlabM, zTop, tone));
	}
	return pieces;
}

/** Parameters of the wrapped stair on a one-cell core: the storey its lower run starts on
 * (the sage box roof), the storey of the corner wrap above the slab, and the roof storey. */
export type WrapStairOptions = Th24Anchor &
	Readonly<{ lowerFrom?: number; lowerFlights?: number; upperFrom?: number; roof?: number; grid?: Th24Grid }>;

/** The wrapped stair for a 5 m spindle: #205 needs about 4.3 m of straight run per 3 m storey
 * on one leg, a 5 m core gives 3.5 m per corner leg, so here half-storey flights switch back on
 * the front-right face below the slab and, beyond the core's right corner, above it up to the
 * roof, past a pink landing that carries the lemon bowl pavilion. */
export function buildWrapStair({
	at,
	base,
	lowerFrom = 5.05,
	lowerFlights = 3,
	upperFrom = 8.6,
	roof = 12,
	grid = th24Grid
}: WrapStairOptions): Th24Part {
	const { x, z } = gridUnits(grid);
	const [i, j] = at;
	const [ox, oy, w] = [x(i), x(j), grid.cellSizeM];
	const upperZ = z(base + upperFrom);
	const upperFlights = 6;
	const upperRise = (z(base + roof) - upperZ) / upperFlights;
	const bowlZ = upperZ + 4 * upperRise;
	const { path, yellow, ochre } = th24Tones;
	return {
		bodies: [],
		pieces: [
			...switchback({
				id: 'stair/low',
				axis: 'x',
				span: [ox + 1.5, ox + w + 2.2],
				inner: [oy - 1.5, oy - 0.2],
				outer: [oy - 2.9, oy - 1.6],
				z0: z(base + lowerFrom),
				flights: lowerFlights,
				riseM: 1.55
			}),
			...switchback({
				id: 'stair/high',
				axis: 'x',
				span: [ox + 1.2, ox + w + 2.2],
				inner: [oy - 1.5, oy - 0.2],
				outer: [oy - 2.9, oy - 1.6],
				z0: upperZ,
				flights: upperFlights,
				riseM: upperRise
			}),
			block('stair/bowl-landing', [ox - 3, oy - 4.2, ox + 4.2, oy], bowlZ - landingSlabM, bowlZ, path),
			{ id: 'stair/bowl-foot', polygon: disc(ox, oy - 2.2, 1.3), base: bowlZ, top: bowlZ + 0.8, tone: ochre },
			{ id: 'stair/bowl', polygon: disc(ox, oy - 2.2, 2.3), base: bowlZ + 0.8, top: bowlZ + 2, tone: yellow }
		],
		tones: {}
	};
}
