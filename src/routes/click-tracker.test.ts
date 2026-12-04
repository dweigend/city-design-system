import { expect, test } from 'bun:test';
import { createClickTracker } from './click-tracker';

test('a press released in place clicks, a drag or cancel does not', () => {
	const click = createClickTracker(6);
	const at = (type: string, x: number, pointerId = 1) => ({
		type,
		clientX: x,
		clientY: 0,
		pointerId
	});
	click.read(at('pointerdown', 0));
	expect(click.read(at('pointermove', 3))).toBe(false);
	expect(click.read(at('pointerup', 4))).toBe(true);
	expect(click.read(at('pointerup', 4))).toBe(false);
	click.read(at('pointerdown', 0));
	expect(click.read(at('pointermove', 20))).toBe(false);
	expect(click.read(at('pointerup', 0))).toBe(false);
	click.read(at('pointerdown', 0));
	expect(click.read(at('pointerup', 0, 2))).toBe(false);
	expect(click.read(at('pointercancel', 0))).toBe(false);
	expect(click.read(at('pointerup', 0))).toBe(false);
});
