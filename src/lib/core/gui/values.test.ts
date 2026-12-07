import { expect, test } from 'bun:test';
import { defineInput } from '../params';
import { controls, createPart, height, material, show, dispatchOf } from './fixtures.test';
import { createGui, createObjectTarget } from './index';

test('choice subsets follow current schema order and are detached', () => {
	const part = createPart({ height, material });
	const gui = createGui(part.target);
	const subset = ['wood', 'clay'];
	gui.controller(part.target, 'material')?.options(subset);
	subset.push('stone');
	const detached = controls(gui.read()).find((entry) => entry.kind === 'choice');
	expect(detached?.options.map(({ value }) => value)).toEqual(['clay', 'wood']);
	part.setSchema({
		height,
		material: {
			...material,
			options: [material.options[2], material.options[1], material.options[0]]
		}
	});
	expect(
		controls(gui.read())
			.find((entry) => entry.kind === 'choice')
			?.options.map(({ value }) => value)
	).toEqual(['wood', 'clay']);
	expect(detached?.options.map(({ value }) => value)).toEqual(['clay', 'wood']);
	expect(() => gui.controller(part.target, 'height')?.options(['clay'])).toThrow(TypeError);
});

test.each([
	['scientific step', { ...height, step: 1e-7, default: 1e-7 }, '0.0000001'],
	['offset minimum', { ...height, min: 0.25, step: 1, default: 1.25 }, '1.25'],
	['off-step default', { ...height, step: 1, default: 1.125 }, '1.125']
] as const)('keeps canonical value and display precision for %s', (_, field, displayValue) => {
	const target = createObjectTarget(defineInput({ height: field }));
	const [control] = controls(createGui(target).read());
	expect(control).toMatchObject({ kind: 'number', value: field.default, displayValue });
});

test('a value capped between steps displays its exact upper bound', () => {
	const target = createObjectTarget(defineInput({ height: { ...height, default: 0, max: 0.75 } }), {
		height: 0.75
	});
	const [control] = controls(createGui(target).read());
	expect(control).toMatchObject({ kind: 'number', value: 0.75, displayValue: '0.75' });
});

test('dispatch rejects invalid values and choices outside the current subset', () => {
	const part = createPart({ height, material, show });
	const gui = createGui(part.target);
	const edits: unknown[] = [];
	for (const key of ['height', 'material', 'show']) {
		gui
			.controller(part.target, key)
			?.onChange((value) => edits.push(value))
			.onFinishChange((value) => edits.push(value));
	}
	gui.controller(part.target, 'material')?.options(['wood', 'bogus']);
	gui.input(dispatchOf(gui.read(), 'material'), 'wood', false);
	part.writes.length = edits.length = 0;
	for (const value of ['stone', 'bogus', {}, null]) {
		gui.input(dispatchOf(gui.read(), 'material'), value, true);
	}
	for (const value of ['false', 0, null]) gui.input(dispatchOf(gui.read(), 'show'), value, true);
	for (const value of ['2', NaN, Infinity, -Infinity, null]) {
		gui.input(dispatchOf(gui.read(), 'height'), value, true);
	}
	expect(part.writes).toEqual([]);
	expect(edits).toEqual([]);
	expect(part.target.read()).toEqual({ height: 1, material: 'wood', show: true });
});

test('formats a snapped decimal step even when its rounded form equals the default', () => {
	const target = createObjectTarget({ height: { ...height, max: 1, step: 0.1, default: 0.3 } });
	const gui = createGui(target);
	gui.input(dispatchOf(gui.read(), 'height'), 0.29, false);
	expect(target.read().height).toBe(0.30000000000000004);
	expect(controls(gui.read())[0]).toMatchObject({
		value: 0.30000000000000004,
		displayValue: '0.3'
	});
});

test('object targets validate their schema and detach field metadata', () => {
	expect(() => createObjectTarget({ height: { ...height, step: 0 } })).toThrow();
	const schema = { height: { ...height } };
	const target = createObjectTarget(schema);
	schema.height.step = 2;
	expect(target.schema().height.step).toBe(1);
	target.set({ height: 3 });
	expect(target.read().height).toBe(3);
});

test('object targets skip listeners unsubscribed during a notification', () => {
	const target = createObjectTarget({ height });
	const calls: string[] = [];
	target.subscribe(() => {
		calls.push('first');
		stop();
	});
	const stop = target.subscribe(() => calls.push('second'));
	target.set({ height: 3 });
	expect(calls).toEqual(['first']);
});
