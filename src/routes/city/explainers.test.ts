import { expect, test } from 'bun:test';
import { cityVolumeParams } from '$lib/domain/city-volume';
import { createCityScenes } from './explainer-scenes';

test('the city isolates a wet ground grid, six parcel cells, and over 100 storeys', () => {
	const scenes = createCityScenes();
	const grid = scenes.grid();
	expect(grid.data.wet).toBeGreaterThan(0);
	expect(grid.data.cells).toBeGreaterThan(grid.data.wet);
	expect(grid.layers.grid.map(({ id }) => id)).toEqual(['dry-plan', 'water-plan']);

	const parcels = scenes.parcels();
	expect(parcels.data).toMatchObject({ cells: 6, merged: 1, seamReserved: false });
	expect(parcels.data.subdivided).toBeGreaterThan(4);
	expect(parcels.layers.parcels.map(({ id }) => id)).toEqual([
		'parcel-ground',
		'pedestrian-lanes',
		'holding-outlines',
		'larger-holdings'
	]);

	const lattice = scenes.lattice();
	expect(Math.min(...lattice.data.storeys)).toBe(1);
	const peak = Math.max(...lattice.data.storeys);
	expect(peak).toBe(cityVolumeParams.storeys.max);
	expect(peak).toBeGreaterThan(100);
	for (const [index, count] of lattice.data.storeys.slice(1).entries())
		expect(Math.abs(count - lattice.data.storeys[index]) / peak).toBeLessThanOrEqual(0.35);
	expect(lattice.data.bays).toBe(lattice.data.storeys.reduce((sum, count) => sum + count, 0));
});
