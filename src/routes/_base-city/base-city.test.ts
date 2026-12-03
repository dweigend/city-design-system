import { expect, test } from 'bun:test';
import { baseCityHouseLimit, readBaseCity } from './base-city';

const viewport = { width: 600, metersPerPixel: 0.6, center: [0, 0, 0] as const };
// One city takes about two seconds to plan; tests that plan several allow for it.
const severalCitiesMs = 60_000;
const base = readBaseCity();

test('stands on ten to thirty houses for the City chapter default seed', () => {
	expect(base.houses.length).toBeGreaterThanOrEqual(10);
	expect(base.houses.length).toBeLessThanOrEqual(baseCityHouseLimit);
	expect(baseCityHouseLimit).toBe(30);
});

test(
	'keeps other seeds within the house limit',
	() => {
		for (const seed of [7, 4242]) expect(readBaseCity(seed).houses.length).toBeLessThanOrEqual(30);
	},
	severalCitiesMs
);

test(
	'returns the same city for the same seed, also from query text',
	() => {
		const again = readBaseCity(String(base.seed));
		expect(again).not.toBe(base);
		expect(again.houses.map(({ door, roofZ }) => [door, roofZ])).toEqual(
			base.houses.map(({ door, roofZ }) => [door, roofZ])
		);
		expect(readBaseCity('not a seed').seed).toBe(base.seed);
	},
	severalCitiesMs
);

test('gives every house a door on the ground and a roof above it', () => {
	for (const house of base.houses) {
		expect(house.roofs.length).toBeGreaterThan(0);
		expect(house.front.topZ).toBeGreaterThan(house.groundZ);
		expect(house.roofZ).toBeGreaterThanOrEqual(house.front.topZ);
	}
});

test('styles the city without changing its geometry', () => {
	const shown = base.present(() => 'full')(viewport);
	expect(shown.map(({ shape }) => shape)).toEqual(base.drawables.map(({ shape }) => shape));
});
