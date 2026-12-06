import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import { readClearSegment, type TerrainMode } from '../../domain/subsurface';
import { readBuriedRemains } from '../../domain/volume-passport';
import { buildSubsurfaceSiteExample } from './example';
import { buildSubsurfaceSite, readSiteColumn } from './index';

test.each(['flat', 'slope', 'terrace'] as const)(
	'a %s section publishes six ordered layer stocks',
	(mode: TerrainMode) => {
		const result = buildSubsurfaceSite(
			{
				address: 'section',
				terrain: { mode, datumZ: 4, origin: [0, 0], grade: [0.16, 0.06] },
				section: { min: [-4, -2], max: [4, 3] },
				groundwaterZ: 2
			},
			Random.create({ seed: 37 })
		);
		const section = result.section;
		if (!section) throw new Error('Expected a section');
		expect(result.column.strata).toHaveLength(6);
		expect(section.parts.length).toBeGreaterThanOrEqual(6);
		expect(new Set(section.parts.map(({ slot }) => slot))).toEqual(
			new Set(['stratum-upper', 'stratum-lower'])
		);
		expect(section.groundwater.flat().every(([, , z]) => z === 2)).toBe(true);
		expect(readSiteColumn(result, [4, 0]).groundwaterZ).toBe(2);
	}
);

test('a slope integrates the full excavation across the footprint and keeps buried provenance queryable', () => {
	const site = buildSubsurfaceSiteExample();
	expect(
		site.basements[0].excavation.reduce((volume, layer) => volume + layer.volumeM3, 0)
	).toBeCloseTo(8);
	expect(site.basements[0].excavation.length).toBeGreaterThan(1);
	expect(site.parts.some(({ slot }) => slot === 'basement')).toBe(true);
	expect(readBuriedRemains(site.passports, 'east-yard')[0].address).toBe(site.remains[0].address);
	const bounds = site.basements[0].bounds;
	expect(readClearSegment(bounds.min, bounds.max, site.obstacles, 0)).toBe(false);
});
