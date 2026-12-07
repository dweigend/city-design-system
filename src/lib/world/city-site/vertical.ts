import { createMixedStoreyBoundaries } from '../../domain/cell-space';
import { columnRoof, type CityColumn } from '../../domain/city-volume';
import type { CityVerticalRecipe } from './recipe';

/** Reads the elevation of one boundary of the repeating city storey schedule. */
export function readCityStoreyElevation(
	vertical: CityVerticalRecipe,
	datumZ: number,
	index: number
): number {
	if (!Number.isFinite(datumZ)) throw new RangeError('City datum elevation must be finite');
	if (!Number.isInteger(index)) throw new RangeError('Storey boundary index must be an integer');
	return vertical.storeyHeightsM
		? createMixedStoreyBoundaries(
				datumZ,
				vertical.storeyHeightsM,
				vertical.levelHeightM,
				index,
				/* Exact arithmetic: read one boundary without its following band. */ 0
			)[0]
		: datumZ + index * vertical.storeyHeightM;
}

/** Lattice level of the column's lowest full bay, above its highest corner. */
function readBaseLevel(column: CityColumn, datumZ: number, levelHeightM: number): number {
	const baseLevel =
		Math.round((columnRoof(column, datumZ, levelHeightM) - datumZ) / levelHeightM) - column.levels;
	if (!Number.isFinite(baseLevel)) throw new RangeError('Column base level must be finite');
	return baseLevel;
}

/** Intersects the vertical windows of all columns supporting a parcel. */
export function readParcelStoreyWindow(
	columns: readonly CityColumn[],
	datumZ: number,
	levelHeightM: number,
	readLevels: (column: CityColumn) => number = ({ levels }) => levels
): { baseLevel: number; roofLevel: number } {
	if (!Number.isFinite(datumZ)) throw new RangeError('City datum elevation must be finite');
	if (!Number.isFinite(levelHeightM) || levelHeightM <= 0) {
		throw new RangeError('Coarse level height must be positive and finite');
	}
	const bases = columns.map((column) => readBaseLevel(column, datumZ, levelHeightM));
	const roofs = columns.map((column, i) => {
		const levels = readLevels(column);
		if (!Number.isFinite(levels)) throw new RangeError('Column storey levels must be finite');
		return bases[i] + levels;
	});
	return {
		baseLevel: Math.max(...bases),
		roofLevel: Math.min(...roofs)
	};
}
