import { expect, test } from 'bun:test';
import { example } from './example';
import { moduleStudySurfaces } from './index';

test('the supported span projects both hosts and one attached room', () => {
	const { drawables, measurements } = example();
	expect(drawables.length).toBeGreaterThan(2);
	expect(measurements.find(({ id }) => id === 'roof-hosts')?.value).toBe(2);
	expect(measurements.find(({ id }) => id === 'plug-in-rooms')?.value).toBe(1);
});

test('the module study paints every slot with a model material token', () => {
	const slots = Object.entries(moduleStudySurfaces);
	expect(slots.map(([slot]) => slot)).toEqual([
		'plinth',
		'upper-stratum',
		'lower-stratum',
		'foundation',
		'basement',
		'module',
		'selected',
		'unsupported',
		'ghost',
		'collar',
		'gangway',
		'port',
		'rejected'
	]);
	expect(slots.every(([, { color }]) => color.startsWith('--model-'))).toBe(true);
});
