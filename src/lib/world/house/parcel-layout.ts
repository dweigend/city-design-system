import { isSimpleRingCounterclockwise, type Vec2 } from '../../core/geometry';
import { createCellSpaceStoreys, type CellSpace, type FineCell } from '../../domain/cell-space';
import { readCount, readFiniteNumber, readList, readRecord, readString } from './document-fields';

/** Detached subdivision and storey boundaries sufficient to repeat a parcel's courtyard. */
export type ParcelHouseLayout = Pick<CellSpace, 'id' | 'cells' | 'houseRules' | 'kind'> &
	Pick<CellSpace, 'datumIndex' | 'storeyHeightsM' | 'storeyElevationsM'> &
	Readonly<{
		coordinates: 'site';
		fillProfile: boolean;
		columnHeights?: Readonly<Record<string, number>>;
	}>;

export function localCoordinates(at: Vec2, rotate: number) {
	const cos = Math.cos(rotate);
	const sin = Math.sin(rotate);
	return ([x, y]: Vec2): Vec2 => {
		const dx = x - at[0];
		const dy = y - at[1];
		return [dx * cos + dy * sin, dy * cos - dx * sin];
	};
}

function readSide(value: unknown): FineCell['sides'][number] {
	const { neighbour, edge, frontage, court } = readRecord(value, 'cell side');
	if (typeof frontage !== 'boolean' || (court !== undefined && court !== true))
		throw new TypeError('Invalid house cell side flags');
	return {
		neighbour: neighbour === null ? null : readString(neighbour, 'cell neighbor'),
		edge: edge === null ? null : readString(edge, 'cell edge'),
		frontage,
		...(court && { court })
	};
}

function readCell(value: unknown): FineCell {
	const { id, parent, corner, ear, quad, cornerIds, sides } = readRecord(value, 'house cell');
	const outline = readList(quad, 'cell outline').map((vertex): Vec2 => {
		const point = readList(vertex, 'cell vertex');
		if (point.length !== 2) throw new TypeError('Expected a two-coordinate cell vertex');
		return [readFiniteNumber(point[0], 'cell east'), readFiniteNumber(point[1], 'cell north')];
	});
	const keys = readList(cornerIds, 'cell corners').map((key) => readString(key, 'cell corner'));
	const edges = readList(sides, 'cell sides').map(readSide);
	if (
		keys.length !== outline.length ||
		edges.length !== outline.length ||
		!isSimpleRingCounterclockwise(outline)
	)
		throw new RangeError('Expected a simple counterclockwise house cell with addressed sides');
	return {
		id: readString(id, 'cell id'),
		parent: readString(parent, 'cell parent'),
		corner: readString(corner, 'cell corner'),
		ear: ear === null ? null : readString(ear, 'cell ear'),
		quad: outline,
		cornerIds: keys,
		sides: edges
	};
}

export function readParcelHouseLayout(value: unknown, at: Vec2, rotate: number): ParcelHouseLayout {
	const {
		id,
		kind,
		cells,
		houseRules,
		datumIndex,
		storeyHeightsM,
		storeyElevationsM,
		coordinates,
		fillProfile,
		columnHeights
	} = readRecord(value, 'parcel house layout');
	if (
		(kind !== undefined && kind !== 'strip') ||
		(coordinates !== undefined && coordinates !== 'site') ||
		typeof fillProfile !== 'boolean'
	)
		throw new TypeError('Invalid parcel layout kind or fill mode');
	const spaceCells = readList(cells, 'house cells').map(readCell);
	const ids = new Set(spaceCells.map((cell) => cell.id));
	if (
		!ids.size ||
		ids.size !== spaceCells.length ||
		spaceCells.some(({ id, sides }) =>
			sides.some(({ neighbour }) => neighbour !== null && (neighbour === id || !ids.has(neighbour)))
		)
	)
		throw new RangeError('Invalid parcel house cell addresses');
	const rules = houseRules === undefined ? undefined : readRecord(houseRules, 'house cell rules');
	const width = rules?.minimumWidthM;
	const connected = rules?.requireConnectedEntrance;
	if (connected !== undefined && typeof connected !== 'boolean')
		throw new TypeError('Invalid parcel house entrance rule');
	const heights =
		columnHeights === undefined
			? undefined
			: Object.fromEntries(
					Object.entries(readRecord(columnHeights, 'parcel column heights')).map(([id, count]) => {
						if (!ids.has(id)) throw new RangeError('Unknown fine cell: ' + id);
						return [id, readCount(count, 'parcel column height')];
					})
				);
	const datum = readFiniteNumber(datumIndex, 'parcel datum index');
	// Older house/1 documents saved cells in world coordinates with the original site pose.
	const toLocal = localCoordinates(at, rotate);
	const layout: ParcelHouseLayout = {
		coordinates: 'site',
		id: readString(id, 'parcel cell space'),
		cells:
			coordinates === 'site'
				? spaceCells
				: spaceCells.map((cell) => ({ ...cell, quad: cell.quad.map(toLocal) })),
		...(kind && { kind }),
		...(rules && {
			houseRules: {
				...(width !== undefined && {
					minimumWidthM: readFiniteNumber(width, 'minimum cell width')
				}),
				...(connected !== undefined && { requireConnectedEntrance: connected })
			}
		}),
		datumIndex: datum,
		storeyHeightsM: readList(storeyHeightsM, 'storey heights').map((z) =>
			readFiniteNumber(z, 'storey height')
		),
		storeyElevationsM: readList(storeyElevationsM, 'storey elevations').map((z) =>
			readFiniteNumber(z, 'storey elevation')
		),
		fillProfile,
		...(heights && { columnHeights: heights })
	};
	readParcelLayoutSpace(layout);
	return layout;
}

export function readParcelLayoutSpace(layout: ParcelHouseLayout): CellSpace {
	const { datumIndex, storeyElevationsM, storeyHeightsM } = layout;
	return createCellSpaceStoreys(layout, {
		datumIndex,
		storeyElevationsM,
		storeyHeightsM,
		baseZ: storeyElevationsM[0],
		storeyCount: storeyHeightsM.length
	});
}

export function readParcelPrismLimit(layout: ParcelHouseLayout): number {
	// A ring has at most n-2 triangles, each with a main prism and two corner piers.
	return layout.cells.reduce((count, { quad }) => count + (quad.length - 2) * 3, 0);
}
