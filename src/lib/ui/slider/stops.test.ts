import { expect, test } from 'bun:test';
import { resolveSliderStops, stepSliderValue } from './stops';

test('bounds coarse pointer stops and keeps individual schema steps reachable by keyboard', () => {
	const range = { min: 0.25, max: 5000.25, step: 1, default: 10.5 };
	const value = 1.25;
	const { stops, bounded } = resolveSliderStops(range, value);
	expect(bounded).toBe(true);
	expect(stops.length).toBeLessThanOrEqual(4100);
	expect(stops.slice(0, 4)).toEqual([0.25, 1.25, 2.25, 4.25]);
	expect(stops).toContain(10.5);
	expect(stops.at(-1)).toBe(5000.25);
	expect(stepSliderValue(range, value, 'ArrowRight')).toBe(2.25);
	expect(stepSliderValue(range, value, 'ArrowLeft')).toBe(0.25);
	expect(stepSliderValue(range, value, 'Home')).toBe(0.25);
	expect(stepSliderValue(range, value, 'End')).toBe(5000.25);

	const max = 2 ** 32 - 1;
	const huge = resolveSliderStops({ min: 0, max, step: 1, default: 0 }, 1);
	expect(huge.bounded).toBe(true);
	expect(huge.stops.length).toBeLessThanOrEqual(4100);
	expect(huge.stops.at(-1)).toBe(max);
});

test('keeps exact offset and decimal stops with off-step defaults and value aliases', () => {
	expect(resolveSliderStops({ min: 0.25, max: 3.25, step: 1, default: 1.5 }, 2.25)).toEqual({
		bounded: false,
		stops: [0.25, 1.25, 1.5, 2.25, 3.25]
	});
	const decimal = { min: 0.1, max: 0.7, step: 0.2, default: 0.4 };
	expect(resolveSliderStops(decimal, 0.1).stops).toEqual([0.1, 0.1 + 0.2, 0.4, 0.5, 0.7]);
	expect(resolveSliderStops(decimal, 0.3).stops).toEqual([0.1, 0.3, 0.4, 0.5, 0.7]);
});
