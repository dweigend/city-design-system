import { defaults } from '../../config/blocks-board';
import type { Patch } from '../../lib/domain/material';
import type { SlotId } from './materials';

const {
	districtCellM: cell,
	districtJointM: joint,
	districtTileThicknessM: tile,
	districtCurbM: curb,
	districtWaterDepthM: waterDepth
} = defaults;

/** A rectangle of whole grid cells: first column, first row, columns and rows. */
export type Cells = readonly [x: number, y: number, columns: number, rows: number];

/** One house of the cut-out. */
export type House = Readonly<{
	id: 'hall' | 'tower' | 'studio' | 'terrace' | 'pavilion';
	cells: Cells;
	storeys: number;
	/** Slot of the walls above the plinth. */
	walls: SlotId;
	/** Storeys of plinth, zero for none. */
	plinth: number;
	windows: boolean;
}>;

/** Columns and rows of the cut-out grid. */
export const districtGrid = [10, 8] as const;

/** The houses of the cut-out on whole cells: a hall and a tower around a court, a
 * studio, a narrow terrace and a glass pavilion. */
export const houses: readonly House[] = [
	{
		id: 'hall',
		cells: [1, 5, 3, 2],
		storeys: 3,
		walls: 'facade',
		plinth: 1,
		windows: true
	},
	{
		id: 'tower',
		cells: [6, 5, 2, 2],
		storeys: 9,
		walls: 'accent',
		plinth: 1,
		windows: true
	},
	{
		id: 'studio',
		cells: [1, 1, 2, 2],
		storeys: 4,
		walls: 'facade',
		plinth: 1,
		windows: true
	},
	{
		id: 'terrace',
		cells: [5, 1, 1, 3],
		storeys: 5,
		walls: 'facade',
		plinth: 1,
		windows: true
	},
	{
		id: 'pavilion',
		cells: [3, 3, 2, 1],
		storeys: 1,
		walls: 'glazing',
		plinth: 0,
		windows: false
	}
];

/** Open ground by slot. Streets ring the block and cross it; every other cell is plaza. */
const water: Cells = [6, 1, 2, 2];
const lawns: readonly Cells[] = [
	[8, 1, 1, 3],
	[8, 5, 1, 2]
];
/** The grove stands on the southern lawn strip. */
export const grove: Cells = [8, 1, 1, 3];
export const groundSlots = ['street', 'plaza', 'lawn', 'water'] as const;

/** One element of the cut-out: a house or one kind of open ground. */
export type ElementId = House['id'] | (typeof groundSlots)[number];

export const elementLabels: Readonly<Record<ElementId, string>> = {
	hall: 'Hall',
	tower: 'Tower',
	studio: 'Studio',
	terrace: 'Terrace',
	pavilion: 'Pavilion',
	street: 'Streets',
	plaza: 'Plazas',
	lawn: 'Lawns',
	water: 'Basin'
};

const inside = ([x, y, w, h]: Cells, cx: number, cy: number) =>
	cx >= x && cx < x + w && cy >= y && cy < y + h;

/** The open-ground slot of one cell, or undefined under a house. */
export function readGroundSlot(cx: number, cy: number): SlotId | undefined {
	const [columns, rows] = districtGrid;
	if (houses.some(({ cells }) => inside(cells, cx, cy))) return undefined;
	if (cx === 0 || cy === 0 || cx === columns - 1 || cy === rows - 1 || cy === 4) return 'street';
	if (inside(water, cx, cy)) return 'water';
	if (lawns.some((cells) => inside(cells, cx, cy))) return 'lawn';
	return 'plaza';
}

function tileTop(slot: SlotId) {
	if (slot === 'street') return 0;
	if (slot === 'water') return -waterDepth;
	return curb;
}

/** The ground tile of one cell, inset by half a joint on each side. */
export function tilePatch(cx: number, cy: number, slot: SlotId): Patch {
	const half = joint / 2;
	return {
		origin: [cx * cell + half, cy * cell + half, tileTop(slot)],
		across: [1, 0, 0],
		normal: [0, 0, 1],
		size: [cell - joint, cell - joint],
		thickness: tile
	};
}
