import { createMixedStoreyBoundaries } from '../../domain/cell-space';
import { columnRoof, type CityColumn } from '../../domain/city-volume';
import type { CityVerticalRecipe } from './recipe';

/** Reads the elevation of one boundary of the repeating city storey schedule. */
export function readCityStoreyElevation(
	vertical: CityVerticalRecipe,
	datumZ: number,
	index: number
): number {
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
	return (
		Math.round((columnRoof(column, datumZ, levelHeightM) - datumZ) / levelHeightM) - column.levels
	);
}

/** Intersects the vertical windows of all columns supporting a parcel. */
export function readParcelStoreyWindow(
	columns: readonly CityColumn[],
	datumZ: number,
	levelHeightM: number,
	readLevels: (column: CityColumn) => number = ({ levels }) => levels
): { baseLevel: number; roofLevel: number } {
	const bases = columns.map((column) => readBaseLevel(column, datumZ, levelHeightM));
	return {
		baseLevel: Math.max(...bases),
		roofLevel: Math.min(...columns.map((column, index) => bases[index] + readLevels(column)))
	};
}
