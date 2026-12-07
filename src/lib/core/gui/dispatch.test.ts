import { expect, test } from 'bun:test';
import { controls, createPart, dispatchOf, height, material } from './fixtures.test';
import { createGui, createObjectTarget } from './index';

test('a synchronous schema removal and re-add silences callbacks for the old edit', () => {
	const part = createPart({ height });
	const gui = createGui(part.target);
	const old = dispatchOf(gui.read(), 'height');
	const observed: string[] = [];
	const calls: unknown[] = [];
	gui
		.controller(part.target, 'height')
		?.onChange((value) => calls.push(['change', value]))
		.onFinishChange((value) => calls.push(['finish', value]));
	gui.subscribe(() => observed.push(dispatchOf(gui.read(), 'height')));
	const stop = part.target.subscribe(() => {
		stop();
		part.setSchema({});
		part.setSchema({ height });
	});
	gui.input(old, 3, true);
	const current = dispatchOf(gui.read(), 'height');
	expect(current).not.toBe(old);
	expect(observed).toEqual([current]);
	expect(calls).toEqual([]);
	gui.input(old, 4, true);
	expect(part.writes).toHaveLength(1);
	gui.input(current, 4, true);
	expect(part.writes).toHaveLength(2);
	expect(calls).toEqual([
		['change', 4],
		['finish', 4]
	]);
});

test.each(['subscriber', 'change callback'] as const)(
	'a rebinding by a %s silences remaining callbacks for the old edit',
	(stage) => {
		const part = createPart({ height });
		const gui = createGui(part.target);
		const old = dispatchOf(gui.read(), 'height');
		const calls: string[] = [];
		const rebind = () => {
			part.setSchema({});
			part.setSchema({ height });
		};
		if (stage === 'subscriber') {
			const stop = gui.subscribe(() => {
				stop();
				rebind();
			});
		}
		gui
			.controller(part.target, 'height')
			?.onChange(() => {
				calls.push('change');
				if (stage === 'change callback') rebind();
			})
			.onFinishChange(() => calls.push('finish'));
		gui.input(old, 3, true);
		expect(dispatchOf(gui.read(), 'height')).not.toBe(old);
		expect(calls).toEqual(stage === 'subscriber' ? [] : ['change']);
	}
);

test('scopes DTO keys by target and gives each inline action its own identity', () => {
	const schema = { height: { ...height, group: 'Shared' } };
	const a = createPart(schema, { id: 'a', actions: { apply: () => {} } });
	const b = createPart(schema, { id: 'b', actions: { apply: () => {} } });
	const gui = createGui(a.target).add(b.target);
	const folder = gui.addFolder('Shared');
	const apply = folder.addAction(a.target, 'apply');
	expect(folder.addAction(a.target, 'apply')).toBe(apply);
	folder.addAction(b.target, 'apply');
	folder.addAction('apply', () => {});
	folder.addAction('apply', () => {});
	expect(controls(gui.read())).toMatchObject([
		{ id: 'a:height', key: 'height' },
		{ id: 'b:height', key: 'height' }
	]);
	expect(gui.read().folders[0]?.actions.map(({ id, label }) => [id, label])).toEqual([
		['a:action:apply', 'apply'],
		['b:action:apply', 'apply'],
		['Shared:action:0', 'apply'],
		['Shared:action:1', 'apply']
	]);
});

test('changed release writes once and callbacks receive the value stored by the target', () => {
	const stored = createObjectTarget({ height });
	const writes: unknown[] = [];
	const target: typeof stored = {
		...stored,
		set(patch, options) {
			writes.push([patch, options]);
			stored.set({ height: 5 });
		}
	};
	const gui = createGui(target);
	const calls: unknown[] = [];
	gui
		.controller(target, 'height')
		?.onChange(() => calls.push('old'))
		.onChange((value) => calls.push(['change', value]))
		.onFinishChange((value) => calls.push(['finish', value]));
	gui.input(dispatchOf(gui.read(), 'height'), 3, true);
	expect(writes).toEqual([[{ height: 3 }, { final: true }]]);
	expect(calls).toEqual([
		['change', 5],
		['finish', 5]
	]);
});

test('deleting from a GUI subscriber skips callbacks and prevents later additions', () => {
	const part = createPart({ height });
	const gui = createGui(part.target);
	const folder = gui.addFolder('Manual');
	const calls: unknown[] = [];
	gui
		.controller(part.target, 'height')
		?.onChange((value) => calls.push(value))
		.onFinishChange((value) => calls.push(value));
	gui.subscribe(() => gui.delete());
	gui.input(dispatchOf(gui.read(), 'height'), 4, true);
	expect(calls).toEqual([]);
	expect(() => gui.addFolder('New')).toThrow(new Error('GUI has been deleted'));
	expect(() => gui.add(part.target)).toThrow(new Error('GUI has been deleted'));
	expect(() => folder.add(part.target, 'height')).toThrow(new Error('GUI has been deleted'));
	expect(() => folder.addAction('New', () => {})).toThrow(new Error('GUI has been deleted'));
});

test('a failed subscription leaves the target unregistered and allows a retry', () => {
	const part = createPart({ height });
	const gui = createGui();
	const failing = {
		...part.target,
		read: () => {
			throw new Error('Unregistered target was read');
		},
		subscribe: () => {
			throw new Error('Subscription failed');
		}
	};
	expect(() => gui.add(failing)).toThrow('Subscription failed');
	expect(gui.read().folders).toEqual([]);
	gui.add(part.target);
	expect(part.listeners.size).toBe(1);
	expect(controls(gui.read())).toHaveLength(1);
});

test('IDs stay distinct when target IDs and keys contain delimiters or overlap inline IDs', () => {
	const field = { ...height, group: 'Shared' };
	const a = createObjectTarget({ 'b:c': field }, undefined, { id: 'a' });
	const b = createObjectTarget({ c: field }, undefined, { id: 'a:b' });
	const target = createObjectTarget({}, undefined, { id: 'Shared', actions: { '0': () => {} } });
	const gui = createGui(a).add(b);
	const folder = gui.addFolder('Shared');
	folder.addAction('Inline', () => {});
	const action = folder.addAction(target, '0');
	expect(folder.addAction(target, '0')).toBe(action);
	const [data] = gui.read().folders;
	expect(new Set(data?.controls.map(({ id }) => id)).size).toBe(2);
	expect(new Set(data?.actions.map(({ id }) => id)).size).toBe(2);
});

test('a write that makes its controller dormant keeps its typed callbacks silent', () => {
	const part = createPart({ height });
	const gui = createGui(part.target);
	const calls: unknown[] = [];
	gui
		.controller(part.target, 'height')
		?.onChange((value) => calls.push(value))
		.onFinishChange((value) => calls.push(value));
	const stop = part.target.subscribe(() => {
		stop();
		part.setSchema({ height: material });
	});
	gui.input(dispatchOf(gui.read(), 'height'), 3, true);
	expect(part.target.read().height).toBe('clay');
	expect(controls(gui.read())).toEqual([]);
	expect(calls).toEqual([]);
});
