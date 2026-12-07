import { expect, test } from 'bun:test';
import { example } from './example';
import {
	controls,
	createContainer,
	createPart,
	dispatchOf,
	height,
	material
} from './fixtures.test';
import { createGui } from './index';

test('a removed layer revives the fetched controller with its state and fresh dispatch', () => {
	const part = createPart({ a: material });
	const scene = createContainer([{ gui: part.target }]);
	const gui = createGui(scene.container);
	const old = dispatchOf(gui.read(), 'a');
	const changes: unknown[] = [];
	const finishes: unknown[] = [];
	const controller = gui
		.controller(part.target, 'a')
		?.name('Finish')
		.options(['clay', 'wood'])
		.onChange((value) => changes.push(value))
		.onFinishChange((value) => finishes.push(value))
		.hide();

	scene.setChildren([]);
	expect(part.listeners.size).toBe(0);
	expect(gui.controller(part.target, 'a')).toBe(controller);
	gui.input(old, 'wood', true);
	scene.setChildren([{ gui: part.target }]);
	expect(part.listeners.size).toBe(1);
	expect(gui.controller(part.target, 'a')).toBe(controller);
	expect(controls(gui.read())).toEqual([]);

	controller?.show();
	const current = dispatchOf(gui.read(), 'a');
	expect(current).not.toBe(old);
	expect(controls(gui.read())).toMatchObject([
		{ label: 'Finish', options: [{ value: 'clay' }, { value: 'wood' }] }
	]);
	gui.input(old, 'wood', true);
	gui.input(current, 'stone', true);
	expect(part.writes).toEqual([]);
	gui.input(current, 'wood', true);
	expect(changes).toEqual(['wood']);
	expect(finishes).toEqual(['wood']);
});

test('a removed layer keeps manual claims active while fetched layer controls go dormant', () => {
	const part = createPart({ height, material });
	const scene = createContainer([{ gui: part.target }]);
	const gui = createGui(scene.container);
	gui.add(part.target, 'height');
	const fetched = gui.controller(part.target, 'material')?.name('Finish');
	const heightDispatch = dispatchOf(gui.read(), 'height');
	const materialDispatch = dispatchOf(gui.read(), 'material');

	scene.setChildren([]);
	expect(part.listeners.size).toBe(1);
	expect(controls(gui.read())).toMatchObject([{ key: 'height', dispatchId: heightDispatch }]);
	expect(gui.controller(part.target, 'material')).toBe(fetched);
	gui.input(materialDispatch, 'wood', true);
	gui.input(heightDispatch, 3, true);
	expect(part.writes).toEqual([{ patch: { height: 3 }, final: true }]);
});

test('failed initialization releases the container and already subscribed children', () => {
	const first = createPart({ height }, { id: 'first' });
	const second = createPart({ height }, { id: 'second' });
	const fail = {
		...second.target,
		subscribe() {
			throw new Error('Second child failed');
		}
	};
	const scene = createContainer([{ gui: first.target }, { gui: fail }]);
	expect(() => createGui(scene.container)).toThrow('Second child failed');
	expect(scene.listeners.size).toBe(0);
	expect(first.listeners.size).toBe(0);
});

test('throwing children or target schema releases the parent subscription', () => {
	const scene = createContainer([]);
	const target = createPart({ height });
	const fail = () => {
		throw new Error('Read failed');
	};
	expect(() => createGui({ ...scene.container, children: fail })).toThrow('Read failed');
	expect(scene.listeners.size).toBe(0);
	expect(() => createGui({ ...target.target, schema: fail })).toThrow('Read failed');
	expect(target.listeners.size).toBe(0);
});

test('container subscription ignores notifications before initialization', () => {
	const scene = createContainer([]);
	let reads = 0;
	const gui = createGui({
		...scene.container,
		children() {
			reads++;
			return [];
		},
		subscribe(fn) {
			fn();
			return scene.container.subscribe(fn);
		}
	});
	expect(reads).toBe(1);
	gui.delete();
	expect(scene.listeners.size).toBe(0);
});

test.each(['control', 'action'] as const)(
	'a failed %s subscription does not reserve a folder',
	(kind) => {
		const part = createPart({ height }, { id: 'part', label: 'Shared', actions: { apply() {} } });
		const scene = createContainer([]);
		const gui = createGui(scene.container);
		const fail = {
			...part.target,
			subscribe() {
				throw new Error('Subscription failed');
			}
		};
		const add = () => (kind === 'control' ? gui.add(fail, 'height') : gui.addAction(fail, 'apply'));
		expect(add).toThrow('Subscription failed');
		gui.addFolder('Later').addAction('Save', () => {});
		gui.add(part.target);
		expect(gui.read().folders.map(({ label }) => label)).toEqual(['Later', 'Shared']);
	}
);

test('deleting from a listener skips later snapshot listeners', () => {
	const part = createPart({ height });
	const gui = createGui(part.target);
	let delivered = 0;
	gui.subscribe(() => gui.delete());
	gui.subscribe(() => delivered++);
	part.target.set({ height: 2 });
	expect(delivered).toBe(0);
});

test('a target with a children property still binds its schema', () => {
	const part = createPart({ height });
	const target = { ...part.target, children: undefined };
	const gui = createGui(target);
	expect(controls(gui.read())).toMatchObject([{ key: 'height' }]);
	expect(part.listeners.size).toBe(1);
});

test('an action-only target is never read for values', () => {
	const part = createPart({}, { id: 'part', actions: { apply() {} } });
	const gui = createGui();
	gui.addAction(
		{
			...part.target,
			read() {
				throw new Error('Unexpected value read');
			}
		},
		'apply'
	);
	expect(gui.read().folders[0]?.actions).toMatchObject([{ label: 'apply' }]);
});

test('the fixed example returns identical DTOs across calls', () => {
	expect(example()).toEqual(example());
});

test.each(['selection', 'layer'] as const)(
	'a failed %s replacement preserves the previous target and snapshot',
	(binding) => {
		const part = createPart({ height });
		const replacement = createPart({ height }, { id: part.target.id, label: 'Replacement' });
		replacement.target.set({ height: 7 });
		const scene = createContainer([{ gui: part.target }]);
		const gui = binding === 'layer' ? createGui(scene.container) : createGui(part.target);
		const before = gui.read();
		const failing = {
			...replacement.target,
			schema() {
				throw new Error('Replacement schema failed');
			}
		};
		const replace = () => {
			if (binding === 'layer') scene.setChildren([{ gui: failing }]);
			else gui.add(failing);
		};
		expect(replace).toThrow('Replacement schema failed');
		expect(gui.read()).toEqual(before);
		expect(replacement.listeners.size).toBe(0);
		expect(part.listeners.size).toBe(1);
		part.target.set({ height: 3 });
		expect(controls(gui.read())).toMatchObject([{ value: 3 }]);
	}
);
