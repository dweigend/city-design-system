import {
	familyNames,
	type Family,
	type SurfaceLevel,
	type CladObject
} from '../../domain/material';
import { specimenSettings } from '../../../config/surface-specimens';
import { familyLabels, levelLabels } from './labels';

/** Ordered sample families and levels from a capture URL. */
export type PlateSelection = Readonly<{
	show?: readonly Family[];
	levels?: readonly SurfaceLevel[];
}>;

/** Resolves a board of families or a detail comparison for the first family. */
export function readPlateEntries(compare: boolean, { show, levels }: PlateSelection) {
	if (compare) {
		const family = show?.[0] ?? 'stripe';
		const sequence = levels?.length ? levels : (['near', 'mid', 'pencil'] as const);
		return sequence.map((level) => ({ family, level }));
	}
	return (show?.length ? show : familyNames).map((family) => ({ family, level: undefined }));
}

/** Stage caption in the order of the sample plates. */
export function readPlateNames(entries: ReturnType<typeof readPlateEntries>) {
	return entries
		.map(({ family, level }) =>
			level ? `${familyLabels[family]} (${levelLabels[level]})` : familyLabels[family]
		)
		.join(', ');
}

/** Triangle counts and family names for the sample board. */
export function readPlateReadings(clad: CladObject, names: string) {
	return [
		{ id: 'triangles', label: 'All plate triangles', value: clad.triangles },
		{
			id: 'largest',
			label: 'Largest plate',
			value: Math.max(...clad.surfaces.map(({ triangles }) => triangles)),
			unit: 'triangles'
		},
		{ id: 'plates', label: 'Plates', value: names },
		{
			id: 'budget',
			label: 'Per-plate budget',
			value: specimenSettings.plateTriangleBudget,
			unit: 'triangles'
		}
	];
}

/** Triangle count and assigned budget for the library body. */
export function readBodyReadings(clad: CladObject) {
	return [
		{ id: 'triangles', label: 'Body triangles', value: clad.triangles },
		{
			id: 'budget',
			label: 'Body budget',
			value: specimenSettings.bodyTriangleBudget,
			unit: 'triangles'
		}
	];
}
