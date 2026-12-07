import { required } from '../../core/invariant';
import {
	boxParts,
	lazyFaceParts,
	groundStoreyRuns,
	slicePartId,
	type HousePart,
	type StoreyRun
} from './part-refs';
import { defaults } from '../../../config/house-court';
import { readStoreyElevation, readStoreyHeight, type FineCell } from '../cell-space';
import { entranceSide, side, type Box } from './boxes';
import {
	buildPrismFaces as extrusion,
	buildRoofRim,
	buildEntranceCanopy,
	buildWindowBand,
	type DressFaces as Faces
} from '../house-dress';
import { builtAt, envelopeRing, type Context } from './context';
import type { HouseCell } from '../massing';
import { envelopeSlices, shellFaces, shells, shellStoreyRuns } from './shells';
import { entranceGround } from './access';
import { cellSolids, type CellSolid } from './fills';
import { exposedWall, type WallRect } from './wall-contact';

import { houseDressScale } from '../house-dress';

const { plotThicknessM, courtRaiseM, faceToleranceM } = defaults;

const exposed = (context: Context, cell: FineCell, i: number, storey: number) =>
	!builtAt(context, cell.sides[i].neighbour, storey);

const level = ({ space }: Context, storey: number) => readStoreyElevation(space, storey);

type Visit = (cell: FineCell, house: HouseCell) => void;

function eachBuilt(context: Context, visit: Visit) {
	for (const cell of context.space.cells) {
		const house = context.occupancy.get(cell.id);
		if (house && house.toStorey > house.fromStorey) visit(cell, house);
	}
}

/** Ground plate of every cell below the parcel ground, and the raised court plates, reaching down
 * to the site's lowest ground as a plinth when the site gives one. The entrance cell with steps
 * keeps plates only on the ground the steps leave free. */
export function plates(context: Context): HousePart[] {
	const z = context.space.baseZ;
	const low = context.house.site.groundZ;
	const base = low === null ? z - plotThicknessM : Math.min(low, z - plotThicknessM);
	const ground = entranceGround(context);
	return context.space.cells.flatMap((cell): HousePart[] => {
		if (cell.id === ground?.cell.id)
			return ground.rest.map((polygon, k) => ({
				id: `${cell.id}/plot/${k}`,
				slot: 'plot',
				runs: groundStoreyRuns(cell.id),
				shape: { kind: 'prism', polygon, base, top: z }
			}));
		return [
			context.occupancy.get(cell.id)?.role === 'court'
				? {
						id: `${cell.id}/court`,
						slot: 'court',
						runs: groundStoreyRuns(cell.id),
						shape: {
							kind: 'prism',
							polygon: cell.quad,
							base: low === null ? z : base,
							top: z + courtRaiseM
						}
					}
				: {
						id: `${cell.id}/plot`,
						slot: 'plot',
						runs: groundStoreyRuns(cell.id),
						shape: { kind: 'prism', polygon: cell.quad, base, top: z }
					}
		];
	});
}

/** The closed envelope of all built cell storeys in the given slot, one mesh per shell: storeys
 * that touch only along an edge go to separate shells, so every shell is two-manifold. The first
 * shell keeps the ID `<space>/envelope`, later ones append `/<index>`. */
export function envelope(context: Context, slot: string, references = false): HousePart[] {
	if (references) {
		const cells = new Map(context.space.cells.map((cell) => [cell.id, cell]));
		return envelopeSlices(context).flatMap((run) => {
			const [id, from, to] = run;
			return lazyFaceParts(
				slicePartId(id, 'envelope', context.space.datumIndex + from),
				slot,
				[run],
				() =>
					extrusion(
						envelopeRing(context, required(cells.get(id), 'envelope cell'), from),
						level(context, from),
						level(context, to)
					),
				{ body: true }
			);
		});
	}
	const layered = context.house.cells.some(({ program }) => program?.length);
	return shells(context, layered).flatMap((members, k) => {
		const runs = shellStoreyRuns(context, members);
		const [cell, from] = runs[0];
		const prefix = `${context.space.id}/envelope`;
		const id = layered
			? `${prefix}/${context.space.datumIndex + from}/${cell}`
			: k
				? `${prefix}/${k}`
				: prefix;
		return lazyFaceParts(
			id,
			slot,
			runs,
			() =>
				shellFaces(context, members).map(({ joints }) => joints.map(({ position }) => position)),
			{ body: true }
		);
	});
}

/** The parapet rim of the merged envelope (MAT-13): along every wall exposed at the top storey,
 * in the given slot, as one mesh. */
export function envelopeRims(context: Context, slot: string): HousePart[] {
	const rims: (() => Faces)[] = [];
	const runs: StoreyRun[] = [];
	eachBuilt(context, (cell, house) => {
		cell.quad.forEach((_, i) => {
			if (exposed(context, cell, i, house.toStorey - 1)) {
				rims.push(() =>
					buildRoofRim(
						envelopeRing(context, cell, house.toStorey - 1),
						i,
						level(context, house.toStorey)
					)
				);
				runs.push([cell.id, house.toStorey - 1, house.toStorey]);
			}
		});
	});
	return lazyFaceParts(`${context.space.id}/rims`, slot, runs, () =>
		rims.flatMap((make) => make())
	);
}

/** The parapet rim of every flat-topped body without a roof solid, in the body's slot. */
export function solidRims(context: Context, solids: readonly CellSolid[]): HousePart[] {
	const roofed = new Set(
		solids.filter(({ key }) => key.endsWith('/roof')).map(({ cell }) => cell.id)
	);
	const tops = new Map<string, CellSolid>();
	for (const s of solids) if (!s.key.endsWith('/roof')) tops.set(s.cell.id, s);
	return [...tops.values()].flatMap((s) => {
		if (!s.flat || roofed.has(s.cell.id)) return [];
		const z = level(context, s.toStorey);
		return lazyFaceParts(`${s.key}/rims`, s.slot, [[s.cell.id, s.toStorey - 1, s.toStorey]], () =>
			s.outline.flatMap((_, i) => buildRoofRim(s.outline, i, z))
		);
	});
}

/** The accent of the house (MAT-10): a canopy slab over the entrance, against the body that
 * stands in the entrance cell, in the `accent` slot. */
// Exact arithmetic: the middle of the frontage side.
export function canopy(context: Context): HousePart[] {
	const entry = entranceSide(context.space, context.house.entrances);
	const house = entry && context.occupancy.get(entry.cell.id);
	if (!entry || !house || house.fromStorey > 0 || house.toStorey <= 0) return [];
	const solids = cellSolids(context).filter(
		({ cell, fromStorey, key }) =>
			cell.id === entry.cell.id && fromStorey === 0 && !key.endsWith('/roof')
	);
	const gap = solids.length ? Math.min(...solids.map(({ gapM }) => gapM)) : 0;
	return boxParts(
		`${context.space.id}/canopy`,
		'accent',
		[buildEntranceCanopy(entry.wall, context.space.baseZ, gap)],
		groundStoreyRuns(entry.cell.id)
	);
}

function windowBandOptions(context: Context, storey: number) {
	return {
		elevationM: level(context, storey),
		heightM: readStoreyHeight(context.space, storey),
		ground: storey === 0,
		scale: context.house.scale === 'large' ? houseDressScale.largeOpeningScaleRatio : 1
	};
}

/** Window openings of one wall storey in side meters and world heights. */
export function openingRects(
	context: Context,
	cell: FineCell,
	i: number,
	storey: number
): WallRect[] {
	const wall = side(envelopeRing(context, cell, storey), i);
	return buildWindowBand(wall, windowBandOptions(context, storey)).map(({ rect }) => rect);
}

/** The storeys of a built run that carry window openings: all, or the ground storey of a large
 * house. */
// Exact arithmetic: one storey.
export function openingStoreys(context: Context, house: HouseCell): number {
	return context.house.scale === 'large'
		? Math.min(house.toStorey, house.fromStorey + 1)
		: house.toStorey;
}

function openingsOnSide(context: Context, cell: FineCell, i: number, storey: number): Box[] {
	const wall = side(envelopeRing(context, cell, storey), i);
	const options = windowBandOptions(context, storey);
	const visible = context.adjoiningWalls.length
		? {
				rectangles: exposedWall(
					context.adjoiningWalls,
					wall,
					options.elevationM,
					level(context, storey + 1)
				),
				toleranceM: faceToleranceM
			}
		: undefined;
	return buildWindowBand(wall, { ...options, visible }).map(({ box }) => box);
}

/** Openings on every exposed wall storey of the house, as one mesh. A large house takes a few big
 * openings instead: the ground storey only, pitch and size scaled by the large opening ratio. */
export function openings(context: Context): HousePart[] {
	const boxes: Box[] = [];
	const runs: StoreyRun[] = [];
	eachBuilt(context, (cell, house) => {
		for (let storey = house.fromStorey; storey < openingStoreys(context, house); storey += 1)
			cell.quad.forEach((_, i) => {
				if (!exposed(context, cell, i, storey)) return;
				const openings = openingsOnSide(context, cell, i, storey);
				if (!openings.length) return;
				boxes.push(...openings);
				runs.push([cell.id, storey, storey + 1]);
			});
	});
	return boxParts(`${context.space.id}/openings`, 'opening', boxes, runs);
}
