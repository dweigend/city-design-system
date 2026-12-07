import type { readHouseFigures } from './sheets';
import type { projectTownSheet } from './town';

export function readHouseReadings(figures: ReturnType<typeof readHouseFigures>) {
	return [
		{
			id: 'cells',
			label: 'Cells built / void',
			value: `${figures.builtCells} / ${figures.voidCells}`
		},
		{
			id: 'floor',
			label: 'Floor area',
			value: figures.floorAreaM2,
			precision: /* Exact arithmetic: print the area to whole square meters. */ 0,
			unit: 'm²'
		},
		{
			id: 'court',
			label: 'Court',
			value: figures.courtAreaM2,
			precision: /* Exact arithmetic: print the area to whole square meters. */ 0,
			unit: 'm²'
		},
		{ id: 'storeys', label: 'Storeys', value: figures.storeys }
	];
}

export function readTownReadings(result: ReturnType<typeof projectTownSheet>) {
	return [
		{ id: 'houses', label: 'Houses', value: result.count },
		...(result.unbuildable.length
			? [{ id: 'unbuildable', label: 'Unbuildable parcels', value: result.unbuildable.length }]
			: []),
		{ id: 'cladding', label: 'Cladding', value: result.triangles, unit: 'triangles' },
		...readHouseReadings(result.figures)
	];
}
