import { expect, test } from 'bun:test';
import type { Shape } from '../../lib/core/object';
import { createClickTracker, pickNearest, readShapeDistance } from './pick';

const box = (x: number, rotation = 0): Shape => ({
	kind: 'box',
	center: [x, 0, 0],
	size: [2, 2, 2],
	rotation
});

test('picks the nearest of two boxes along the ray and misses beside them', () => {
	const targets = [
		{ value: 'far', shape: box(10) },
		{ value: 'near', shape: box(4) }
	];
	expect(pickNearest({ origin: [0, 0, 0], direction: [1, 0, 0] }, targets)).toBe('near');
	expect(pickNearest({ origin: [0, 5, 0], direction: [1, 0, 0] }, targets)).toBeUndefined();
	expect(pickNearest({ origin: [20, 0, 0], direction: [1, 0, 0] }, targets)).toBeUndefined();
	expect(readShapeDistance({ origin: [0, 0, 0], direction: [1, 0, 0] }, box(4))).toBeCloseTo(3);
	expect(
		readShapeDistance({ origin: [0, 0, 0], direction: [1, 0, 0] }, box(4, Math.PI / 4))
	).toBeCloseTo(4 - Math.SQRT2);
});

test('hits both sides of a mesh triangle and ignores one behind the origin', () => {
	const shape: Shape = { kind: 'mesh', positions: [0, 0, 0, 2, 0, 0, 0, 2, 0], indices: [0, 1, 2] };
	expect(readShapeDistance({ origin: [0.5, 0.5, 3], direction: [0, 0, -1] }, shape)).toBeCloseTo(3);
	expect(readShapeDistance({ origin: [0.5, 0.5, -3], direction: [0, 0, 1] }, shape)).toBeCloseTo(3);
	expect(readShapeDistance({ origin: [0.5, 0.5, -3], direction: [0, 0, -1] }, shape)).toBe(
		Infinity
	);
	expect(readShapeDistance({ origin: [3, 3, 3], direction: [0, 0, -1] }, shape)).toBe(Infinity);
});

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
