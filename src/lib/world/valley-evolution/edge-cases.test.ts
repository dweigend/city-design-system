import { expect, test } from 'bun:test';
import type { Vec2 } from '../../core/geometry';
import { Valley, type DrainageLake } from '../../domain/valley';
import { createValleyEvolution } from './index';
import { oxbowFixture } from './cutoff-fixture.evidence';

test('the active river takes precedence within an overlapping oxbow cell', () => {
	const state = oxbowFixture(Valley.create({ seed: 1201 }), 25).readYear(2.5);
	expect(state.sampleTerrain(-9, 151)).toMatchObject({ waterKind: 'river', lakeId: null });
});

test('the lake guard rejects water crossed strictly between two accepted endpoints', () => {
	const valley = Valley.create({ seed: 1201 });
	const x = 20.6515;
	const y = 593.9815;
	const half = 0.5;
	const outline: readonly Vec2[] = [
		[x - half, y - half],
		[x + half, y - half],
		[x + half, y + half],
		[x - half, y + half]
	];
	const lake: DrainageLake = {
		id: -1,
		area: 1,
		level: 1,
		depth: 1,
		outlet: outline[0],
		sillElevation: 1,
		downstream: null,
		rings: [outline],
		vertices: outline,
		indices: [0, 1, 2, 0, 2, 3]
	};
	expect(() =>
		createValleyEvolution({
			valley: { ...valley, lakes: [lake] },
			mobility: 10,
			endYear: 2.5
		})
	).toThrow('reach-crosses-lake');
});

test('anchor blending keeps each river sample submerged and inside the bank', () => {
	const valley = Valley.create({ seed: 1201 });
	const state = createValleyEvolution({ valley, endYear: 2.5 }).readYear(1.25);
	const sample = (x: number, y: number) => state.sampleTerrain(x, y);
	const reported = sample(66, 752);
	expect(reported.waterKind).toBe('river');
	expect(reported.height).toBeLessThanOrEqual(reported.water);
	expect(reported.bank).toBeLessThan(0);
	let waterSamples = 0;
	for (let y = 650; y <= 850; y += 5) {
		for (let x = -100; x <= 100; x += 5) {
			const { height, water, bank, waterKind } = sample(x, y);
			if (waterKind !== 'river') continue;
			waterSamples++;
			expect(height).toBeLessThanOrEqual(water);
			expect(bank).toBeLessThan(0);
		}
	}
	expect(waterSamples).toBeGreaterThan(100);
});
