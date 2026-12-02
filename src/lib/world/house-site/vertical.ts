import { createMixedStoreyBoundaries, type StoreySizing } from '../../domain/cell-space';
import type { CityVerticalRecipe } from '../city-site';

type EmptyStoreySizing = Readonly<{
	status: 'empty';
	reason: 'no-full-storey';
	storeyCount: 0;
	lowerZ: number;
	upperZ: number;
}>;

type FullStoreySizing = StoreySizing &
	Readonly<{ status: 'sized'; datumIndex: number; storeyElevationsM: readonly number[] }>;

/** Reads the elevation of one boundary of the repeating city storey schedule. */
export function readCityStoreyElevation(
	vertical: CityVerticalRecipe,
	datumZ: number,
	index: number
) {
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

/** Intersects the common bay and sampled terrain with complete bands on the city datum. */
export function createParcelStoreySizing(
	vertical: CityVerticalRecipe,
	datumZ: number,
	baseLevel: number,
	roofLevel: number,
	groundZ?: number
): EmptyStoreySizing | FullStoreySizing {
	const { levelHeightM, storeyHeightM, storeyHeightsM, storeysPerLevel } = vertical;
	const first = baseLevel * storeysPerLevel;
	const count = (roofLevel - baseLevel) * storeysPerLevel;
	const lowerZ = Math.max(datumZ + baseLevel * levelHeightM, groundZ ?? -Infinity);
	const upperZ = datumZ + roofLevel * levelHeightM;
	const empty = {
		status: 'empty',
		reason: 'no-full-storey',
		storeyCount: /* Exact arithmetic: zero full bands fit. */ 0,
		lowerZ,
		upperZ
	} as const;
	if (count <= 0) return empty;
	const boundaries = storeyHeightsM
		? createMixedStoreyBoundaries(datumZ, storeyHeightsM, levelHeightM, first, count)
		: Array.from({ length: count + 1 }, (_, index) => datumZ + (first + index) * storeyHeightM);
	const start = boundaries.findIndex((height) => {
		const tolerance =
			/* Exact arithmetic: bounded rounding slack across repeated mixed cycles. */ 16 *
			Number.EPSILON *
			Math.max(Math.abs(height), Math.abs(lowerZ), levelHeightM);
		return height + tolerance >= lowerZ;
	});
	if (start < 0 || start === count) return empty;
	return {
		status: 'sized',
		baseZ: boundaries[start],
		datumIndex: first + start,
		storeyCount: count - start,
		storeyElevationsM: boundaries.slice(start),
		...(storeyHeightsM
			? {
					storeyHeightsM: Array.from(
						{ length: count - start },
						(_, index) => storeyHeightsM[(start + index) % storeysPerLevel]
					)
				}
			: { storeyHeightM })
	};
}
