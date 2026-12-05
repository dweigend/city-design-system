import { readVertexMean } from '../../../../../../lib/core/geometry';
import { readBayCells } from '../../../../../../lib/domain/address-space';
import { prepareSpecimen } from '../../run';
import { th14 } from '../../th-14';

export const tiles = ['air', 'plinth', 'band', 'upper'] as const;
export type Tile = (typeof tiles)[number];
export type Label = Tile | 'ground';
export type Grid = readonly Tile[];
export type Cell = readonly [x: number, y: number, z: number];
export type ZoneZ = readonly [minZ: number, maxZ: number];
export const axes = ['+x', '+y', '+z'] as const;
export const directions: readonly Cell[] = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1],
	[-1, 0, 0],
	[0, -1, 0],
	[0, 0, -1]
];
export const fullZone: ZoneZ = [0, 9];
export const cells: readonly Cell[] = Array.from({ length: 250 }, (_, i) => [
	(i % 5) - 2,
	(Math.floor(i / 5) % 5) - 2,
	Math.floor(i / 25)
]);

export function cellIndex([x, y, z]: Cell): number {
	return x >= -2 && x <= 2 && y >= -2 && y <= 2 && z >= 0 && z <= 9
		? x + 2 + 5 * (y + 2) + 25 * z
		: -1;
}

export function offset([x, y, z]: Cell, [dx, dy, dz]: Cell): Cell {
	return [x + dx, y + dy, z + dz];
}

export function readLabel(grid: Grid, cell: Cell): Label {
	if (cell[2] === -1) return 'ground';
	return grid[cellIndex(cell)] ?? 'air';
}

export function isSolid(tile: Label): tile is Exclude<Tile, 'air'> {
	return tile !== 'air' && tile !== 'ground';
}

export function inZone(cell: Cell, [minZ, maxZ]: ZoneZ): boolean {
	return cellIndex(cell) >= 0 && cell[2] >= minZ && cell[2] <= maxZ;
}

type Counts = Map<string, number>;

function increment(counts: Counts, key: string) {
	counts.set(key, (counts.get(key) ?? 0) + 1);
}

export function countPairs(grid: Grid, solidsOnly = false, zone = fullZone) {
	return axes.map((_, axis) => {
		const counts: Counts = new Map();
		const direction = directions[axis];
		for (const cell of cells) {
			const next = offset(cell, direction);
			const previous = offset(cell, directions[axis + 3]);
			const add = (a: Cell, b: Cell) => {
				if (!inZone(a, zone) && !inZone(b, zone)) return;
				if ((cellIndex(a) >= 0 && !inZone(a, zone)) || (cellIndex(b) >= 0 && !inZone(b, zone)))
					return;
				const from = readLabel(grid, a);
				const to = readLabel(grid, b);
				if (!solidsOnly || isSolid(from) || isSolid(to)) increment(counts, `${from}:${to}`);
			};
			add(cell, next);
			if (cellIndex(previous) < 0) add(previous, cell);
		}
		return counts;
	});
}

const windowOffsets: readonly Cell[] = Array.from({ length: 8 }, (_, i) => [
	i & 1,
	(i >> 1) & 1,
	i >> 2
]);

export function countWindows(grid: Grid, solidsOnly = false, zone = fullZone) {
	const counts: Counts = new Map();
	const firstZ = zone[0] === fullZone[0] ? zone[0] - 1 : zone[0];
	const lastZ = zone[1] === fullZone[1] ? zone[1] : zone[1] - 1;
	for (let z = firstZ; z <= lastZ; z++)
		for (let y = -3; y <= 2; y++)
			for (let x = -3; x <= 2; x++) {
				const labels = windowOffsets.map((delta) => readLabel(grid, offset([x, y, z], delta)));
				if (!solidsOnly || labels.some(isSolid)) increment(counts, labels.join(':'));
			}
	return counts;
}

export function extractRules() {
	const { occupancy, site } = prepareSpecimen(th14);
	const grid = cells.map((): Tile => 'air');
	let matched = 0;
	for (const column of site.columns) {
		const [centerX, centerY] = readVertexMean(column.corners.map(({ position }) => position));
		const x = Math.floor(centerX / th14.site.cellSizeM);
		const y = Math.floor(centerY / th14.site.cellSizeM);
		for (let z = 0; z < th14.storeys; z++) {
			for (const { id } of readBayCells(site.space, `${column.planCellId}/level/${z}`)) {
				const label = occupancy.get(id);
				if (label === undefined) continue;
				const index = cellIndex([x, y, z]);
				if (index < 0 || !tiles.includes(label as Tile) || label === 'air' || grid[index] !== 'air')
					throw new RangeError(`Unexpected specimen occupancy ${id}: ${label}`);
				grid[index] = label as Tile;
				matched++;
			}
		}
	}
	if (matched !== occupancy.size)
		throw new RangeError('Some target occupancy could not be addressed');

	const tileCounts = Object.fromEntries(
		tiles.map((tile) => [tile, grid.filter((label) => label === tile).length])
	) as Record<Tile, number>;
	const tilePercentages = Object.fromEntries(
		tiles.map((tile) => [tile, (100 * tileCounts[tile]) / cells.length])
	) as Record<Tile, number>;
	const pairCounts = countPairs(grid);
	const allowedTransitions = pairCounts.map((counts) => new Set(counts.keys()));
	return {
		grid,
		site,
		tileCounts,
		tilePercentages,
		pairCounts,
		allowedTransitions,
		windowCounts: countWindows(grid)
	};
}

export const target = extractRules();
