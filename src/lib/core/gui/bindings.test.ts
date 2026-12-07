import { expect, test } from 'bun:test';
import {
	controls,
	createContainer,
	createPart,
	dispatchOf,
	height,
	material
} from './fixtures.test';
import { createGui, createObjectTarget } from './index';

test.each(['selection', 'layer'] as const)('%s follows current schema order', (binding) => {
	const part = createPart({ level: height, x: height, y: height });
	const scene = createContainer([{ gui: part.target }]);
	const gui = binding === 'layer' ? createGui(scene.container) : createGui(part.target);
	const keys = () => controls(gui.read()).map(({ key }) => key);
	expect(keys()).toEqual(['level', 'x', 'y']);
	part.setSchema({ level: height, z: height, x: height });
	expect(keys()).toEqual(['level', 'z', 'x']);
	part.setSchema({ level: height, middle: height, z: height, x: height });
	expect(keys()).toEqual(['level', 'middle', 'z', 'x']);
});

test('manual fields follow claim order across targets and schema changes', () => {
	const first = createPart({ x: height, y: height }, { id: 'first' });
	const second = createPart({ z: height }, { id: 'second' });
	const gui = createGui(first.target).add(second.target);
	const folder = gui.addFolder('Manual');
	folder.add(first.target, 'y');
	folder.add(second.target, 'z');
	folder.add(first.target, 'x');
	folder.add(first.target, 'y');
	first.setSchema({ x: height, y: height });
	expect(gui.read().folders[0]?.controls.map(({ key }) => key)).toEqual(['y', 'z', 'x']);
});

const numericChoice = {
	kind: 'choice',
	label: 'Tier',
	default: 1,
	options: [{ value: 1, label: 'One' }]
} as const;

test.each(['fetched', 'claimed'] as const)(
	'a %s choice goes dormant when options gain an incompatible primitive type',
	(binding) => {
		const typedTarget = createObjectTarget({ material }, undefined, { id: 'part' });
		const scene = createContainer([{ gui: typedTarget }]);
		const gui = createGui(scene.container);
		const calls: string[] = [];
		const controller =
			binding === 'fetched'
				? gui.controller(typedTarget, 'material')
				: gui.addFolder('Manual').add(typedTarget, 'material');
		const original = dispatchOf(gui.read(), 'material');
		controller?.onChange((value) => calls.push(value)).onFinishChange((value) => calls.push(value));

		for (const field of [
			numericChoice,
			{ ...material, options: [...material.options, ...numericChoice.options] }
		]) {
			const replacement = createObjectTarget({ material: field }, undefined, {
				id: typedTarget.id
			});
			scene.setChildren([{ gui: replacement }]);
			for (const control of controls(gui.read())) gui.input(control.dispatchId, 1, true);
			gui.input(original, 1, true);
			expect(controls(gui.read())).toEqual([]);
			expect(calls).toEqual([]);
		}

		scene.setChildren([{ gui: typedTarget }]);
		const current = dispatchOf(gui.read(), 'material');
		expect(current).not.toBe(original);
		expect(gui.controller(typedTarget, 'material')).toBe(controller);
		gui.input(current, 'wood', true);
		expect(calls).toEqual(['wood', 'wood']);
	}
);

test('an unclaimed choice accepts a new primitive type with a new dispatch ID', () => {
	const part = createPart({ material });
	const gui = createGui(part.target);
	const original = dispatchOf(gui.read(), 'material');
	part.setSchema({ material: numericChoice });
	const current = dispatchOf(gui.read(), 'material');
	expect(current).not.toBe(original);
	gui.input(original, 1, true);
	expect(part.writes).toEqual([]);
	expect(controls(gui.read())).toMatchObject([{ kind: 'choice', value: 1 }]);
});

test.each(['unclaimed', 'fetched', 'claimed'] as const)(
	'a %s mixed choice gets fresh dispatch IDs across compatible kind-class changes',
	(binding) => {
		const mixed = { ...material, options: [...material.options, ...numericChoice.options] };
		const part = createPart({ material: mixed });
		const gui = createGui(part.target);
		if (binding === 'fetched') gui.controller(part.target, 'material');
		if (binding === 'claimed') gui.add(part.target, 'material');
		let previous = dispatchOf(gui.read(), 'material');
		for (const field of [material, mixed, numericChoice, mixed]) {
			part.setSchema({ material: field });
			const current = dispatchOf(gui.read(), 'material');
			expect(current).not.toBe(previous);
			previous = current;
		}
	}
);

test('controller lookup preserves identity through schema dormancy', () => {
	const part = createPart({ height });
	const gui = createGui(part.target);
	const controller = gui.controller(part.target, 'height');
	expect(controller).toBeDefined();
	part.setSchema({});
	expect(gui.controller(part.target, 'height')).toBe(controller);
	part.setSchema({ height });
	expect(gui.controller(part.target, 'height')).toBe(controller);
});

test('removing a layer discards unfetched siblings of dormant controllers', () => {
	const part = createPart({ height, material });
	const scene = createContainer([{ gui: part.target }]);
	const gui = createGui(scene.container);
	const fetched = gui.controller(part.target, 'height');
	scene.setChildren([]);
	expect(gui.controller(part.target, 'height')).toBe(fetched);
	expect(gui.controller(part.target, 'material')).toBeUndefined();
	scene.setChildren([{ gui: part.target }]);
	expect(gui.controller(part.target, 'material')).toBeDefined();
});
