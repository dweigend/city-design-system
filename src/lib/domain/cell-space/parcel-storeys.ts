import { createMixedStoreyBoundaries } from './storeys';
import type { StoreySizing } from './types';

/** A uniform or ordered mixed stack repeated at each coarse level of a parcel. */
export type ParcelStoreySchedule = Readonly<{ levelHeightM: number; storeysPerLevel: number }> &
	(
		| Readonly<{ storeyHeightM: number; storeyHeightsM?: undefined }>
		| Readonly<{ storeyHeightM?: undefined; storeyHeightsM: readonly number[] }>
	);

type EmptyStoreySizing = Readonly<{
	status: 'empty';
	reason: 'no-full-storey';
	storeyCount: 0;
	lowerZ: number;
	upperZ: number;
}>;

type FullStoreySizing = StoreySizing &
	Readonly<{ status: 'sized'; datumIndex: number; storeyElevationsM: readonly number[] }>;

function assertValidSchedule(schedule: ParcelStoreySchedule): void {
	const { levelHeightM, storeyHeightM, storeyHeightsM, storeysPerLevel } = schedule;
	if (!Number.isFinite(levelHeightM) || levelHeightM <= 0) {
		throw new RangeError('Parcel level height must be positive and finite');
	}
	if (!Number.isInteger(storeysPerLevel) || storeysPerLevel <= 0) {
		throw new RangeError('Storeys per level must be a positive integer');
	}
	if (storeyHeightsM) {
		if (storeyHeightsM.length !== storeysPerLevel) {
			throw new RangeError('Mixed storey heights must match storeysPerLevel');
		}
		for (const height of storeyHeightsM) {
			if (!Number.isFinite(height) || height <= 0) {
				throw new RangeError('Mixed storey heights must be positive and finite');
			}
		}
	} else if (!Number.isFinite(storeyHeightM) || storeyHeightM <= 0) {
		throw new RangeError('Uniform storey height must be positive and finite');
	}
}

/** Intersects the common bay and sampled terrain with complete bands on the coarse datum. */
export function createParcelStoreySizing(
	schedule: ParcelStoreySchedule,
	datumZ: number,
	baseLevel: number,
	roofLevel: number,
	groundZ?: number
): EmptyStoreySizing | FullStoreySizing {
	assertValidSchedule(schedule);
	if (!Number.isFinite(datumZ)) throw new RangeError('Parcel datum elevation must be finite');
	if (!Number.isInteger(baseLevel) || !Number.isInteger(roofLevel)) {
		throw new RangeError('Parcel base and roof levels must be integers');
	}
	if (groundZ !== undefined && !Number.isFinite(groundZ)) {
		throw new RangeError('Parcel ground elevation must be finite');
	}
	const { levelHeightM, storeyHeightM, storeyHeightsM, storeysPerLevel } = schedule;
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
