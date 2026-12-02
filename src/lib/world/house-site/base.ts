import { columnRoof, type CityColumn } from '../../domain/city-volume';

/** Lattice level of the column's lowest full bay, above its highest corner. */
export function readBaseLevel(column: CityColumn, datumZ: number, levelHeightM: number): number {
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
) {
	const bases = columns.map((column) => readBaseLevel(column, datumZ, levelHeightM));
	return {
		baseLevel: Math.max(...bases),
		roofLevel: Math.min(...columns.map((column, i) => bases[i] + readLevels(column)))
	};
}
