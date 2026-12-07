import { expect, test } from 'bun:test';
import { createHouseObject } from '../../lib/domain/house-court';
import {
	projectMassing,
	createMassingSpecimen,
	massingVariants
} from '$lib/scene/architecture-projection';

test('the massing specimen uses the existing addressed envelope part IDs across styles', () => {
	const specimen = createMassingSpecimen('rectangle', 'neutral', 3);
	const { baseline, space, ground } = specimen;
	const addressed = createHouseObject(space, baseline.base, 'block', undefined, [], true);
	const originalIds = addressed.parts.filter(({ slot }) => slot === 'mass').map(({ id }) => id);
	const groundIds = new Set(ground.parts.filter(({ slot }) => slot !== 'mass').map(({ id }) => id));
	const { drawables } = projectMassing(specimen, massingVariants[0]);
	expect(drawables.filter(({ id }) => !groundIds.has(id)).map(({ id }) => id)).toEqual(originalIds);

	const memphis = createMassingSpecimen('rectangle', 'memphis', 3);
	const combined = projectMassing(memphis, massingVariants[3]);
	expect(memphis.baseline.base.styleId).toBe('memphis');
	expect(combined.drawables.length).toBeGreaterThan(0);
});

test('massing reductions keep the occupied cells, terraces and openings measurable', () => {
	const specimen = createMassingSpecimen('rectangle', 'memphis', 3);
	const [baseline, ...variants] = massingVariants.map(
		(variant) => projectMassing(specimen, variant).measurements
	);
	const value = (readings: typeof baseline, id: string) =>
		Number(readings.find((reading) => reading.id === id)?.value);
	for (const readings of variants) {
		expect(value(readings, 'occupied-cells')).toBeLessThan(value(baseline, 'occupied-cells'));
	}
	const combined = variants.at(-1);
	if (!combined) throw new Error('Expected the combined massing variant');
	expect(value(combined, 'terraces')).toBeGreaterThan(0);
	expect(value(combined, 'pass-throughs')).toBeGreaterThan(0);
});
