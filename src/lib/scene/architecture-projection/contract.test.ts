import { expect, test } from 'bun:test';
import { example } from './example';

test('the supported span projects both hosts and one attached room', () => {
	const { drawables, measurements } = example();
	expect(drawables.length).toBeGreaterThan(2);
	expect(measurements.find(({ id }) => id === 'roof-hosts')?.value).toBe(2);
	expect(measurements.find(({ id }) => id === 'plug-in-rooms')?.value).toBe(1);
});
