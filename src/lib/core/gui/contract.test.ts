import { expect, test } from 'bun:test';
import { defineInput } from '../params';
import { controls, createPart, dispatchOf, height, material, show } from './fixtures.test';
import { createGui, createObjectTarget } from './index';

test.each([
	['full', undefined, ['height', 'show', 'material']],
	['omit', { omit: ['material'] }, ['height', 'show']],
	['values', { height: 9, show: false }, ['height', 'show']]
] as const)('%s selection gains matching keys when the schema changes', (_, selection, keys) => {
	const part = createPart({ height });
	const gui = createGui(part.target, selection);
	expect(controls(gui.read()).map(({ key }) => key)).toEqual(['height']);
	part.setSchema({ height, show, material });
	expect(controls(gui.read()).map(({ key }) => key)).toEqual([...keys]);
	expect(part.target.read()).toEqual({ height: 1, show: true, material: 'clay' });
	expect(part.writes).toEqual([]);
});

test('manual claims retain the controller and take precedence over selections', () => {
	const target = createObjectTarget(
		defineInput({
			height: { ...height, group: 'Building' },
			show: { ...show, group: 'Building' },
			material
		})
	);
	const gui = createGui({ title: 'Preview' });
	const folder = gui.addFolder('Manual', { open: false });
	const manual = folder.add(target, 'height');
	expect(gui.addFolder('Manual')).toBe(folder);
	gui.add(target, { omit: ['material'] });
	expect(gui.controller(target, 'height')).toBe(manual);
	expect(gui.read().title).toBe('Preview');
	expect(
		gui
			.read()
			.folders.map(({ label, defaultOpen, controls }) => [
				label,
				defaultOpen,
				controls.map(({ key }) => key)
			])
	).toEqual([
		['Manual', false, ['height']],
		['Building', true, ['show']]
	]);
	gui.addFolder('Manual').add(target, 'material');
	expect(gui.read().folders).toHaveLength(2);
	expect(gui.controller(target, 'show')).toBe(gui.add(target, 'show'));
	expect(
		gui
			.read()
			.folders.flatMap(({ controls }) => controls.map(({ key }) => key))
			.sort()
	).toEqual(['height', 'material', 'show']);
});

test('missing and kind-changed fields go dormant and reject earlier dispatch IDs', () => {
	const part = createPart({ height });
	const gui = createGui(part.target);
	const changes: unknown[] = [];
	const controller = gui
		.controller(part.target, 'height')
		?.onChange((value) => changes.push(value));
	const initial = dispatchOf(gui.read(), 'height');
	part.setSchema({});
	expect(gui.read().folders).toEqual([]);
	part.setSchema({ height: material });
	expect(gui.read().folders).toEqual([]);
	gui.input(initial, 3, true);
	part.setSchema({ height });
	const returned = dispatchOf(gui.read(), 'height');
	expect(returned).not.toBe(initial);
	expect(gui.controller(part.target, 'height')).toBe(controller);
	part.setSchema({ height: material });
	expect(gui.read().folders).toEqual([]);
	part.setSchema({ height });
	const latest = dispatchOf(gui.read(), 'height');
	expect(latest).not.toBe(returned);
	gui.input(initial, 3, true);
	gui.input(returned, 3, true);
	expect(part.writes).toEqual([]);
	expect(changes).toEqual([]);
	gui.input(latest, 3, true);
	expect(changes).toEqual([3]);
});

test('an unchanged release calls only the finish callback and skips target.set', () => {
	const { target, writes } = createPart({ height });
	const gui = createGui(target);
	const changes: unknown[] = [];
	const finishes: unknown[] = [];
	gui
		.controller(target, 'height')
		?.onChange((value) => changes.push(value))
		.onFinishChange((value) => finishes.push(value));
	gui.input(dispatchOf(gui.read(), 'height'), 1.2, true);
	expect(writes).toEqual([]);
	expect(changes).toEqual([]);
	expect(finishes).toEqual([1]);
});

test('a write the target ignores does not report a value change', () => {
	const part = createPart({ height });
	const target = { ...part.target, set() {} };
	const gui = createGui(target);
	const changes: unknown[] = [];
	const finishes: unknown[] = [];
	gui
		.controller(target, 'height')
		?.onChange((value) => changes.push(value))
		.onFinishChange((value) => finishes.push(value));

	gui.input(dispatchOf(gui.read(), 'height'), 3, true);
	expect(changes).toEqual([]);
	expect(finishes).toEqual([1]);
});

test('a live drag writes once per distinct step and finishes on unchanged release', () => {
	const { target, writes } = createPart({ height });
	const gui = createGui(target);
	const changes: unknown[] = [];
	const finishes: unknown[] = [];
	gui
		.controller(target, 'height')
		?.onChange((value) => changes.push(value))
		.onFinishChange((value) => finishes.push(value));
	let notifications = 0;
	gui.subscribe(() => notifications++);
	const id = dispatchOf(gui.read(), 'height');
	for (const value of [2.2, 3, 10.4]) gui.input(id, value, false);
	gui.input(id, 10, true);
	expect(writes).toEqual([
		{ patch: { height: 2 }, final: false },
		{ patch: { height: 3 }, final: false },
		{ patch: { height: 10 }, final: false }
	]);
	expect(changes).toEqual([2, 3, 10]);
	expect(finishes).toEqual([10]);
	expect(notifications).toBe(3);
});

test('external writes notify GUI readers with edit callbacks silent', () => {
	const target = createObjectTarget(defineInput({ height }));
	const gui = createGui(target);
	const observations: unknown[] = [];
	const edits: unknown[] = [];
	gui.subscribe(() => observations.push(controls(gui.read())[0]?.value));
	gui
		.controller(target, 'height')
		?.onChange((value) => edits.push(value))
		.onFinishChange((value) => edits.push(value));
	const detached = gui.read();
	target.set({ height: 4.2 });
	target.set({ height: 4.1 });
	expect(edits).toEqual([]);
	expect(observations).toEqual([4]);
	expect(controls(gui.read())[0]?.value).toBe(4);
	expect(controls(detached)[0]?.value).toBe(1);
});

test('schema and manual visibility combine and block dispatch along with disabled state', () => {
	const target = createObjectTarget(
		defineInput({
			show,
			material,
			height: { ...height, visibleWhen: { key: 'show', equals: true } },
			floors: { ...height, visibleWhen: { key: 'material', oneOf: ['wood', 'stone'] } },
			roof: { ...height, visibleWhen: { key: 'absent', equals: true } }
		})
	);
	const gui = createGui(target);
	const ids = () => controls(gui.read()).map(({ key }) => key);
	expect(ids()).toEqual(['show', 'material', 'height', 'roof']);
	const id = dispatchOf(gui.read(), 'height');
	const controller = gui.controller(target, 'height');
	controller?.hide();
	gui.input(id, 8, true);
	expect(ids()).toEqual(['show', 'material', 'roof']);
	controller?.show().disable();
	gui.input(id, 8, true);
	expect(controls(gui.read()).find(({ key }) => key === 'height')?.disabled).toBe(true);
	controller?.enable();
	target.set({ show: false, material: 'wood' });
	gui.input(id, 8, true);
	expect(ids()).toEqual(['show', 'material', 'floors', 'roof']);
	expect(target.read().height).toBe(1);
});

test('unclaimed controls rebind across kinds while manual claims wait for the original kind', () => {
	const part = createPart({ selected: height, claimed: height });
	const gui = createGui(part.target);
	const claimed = gui.add(part.target, 'claimed');
	const previous = dispatchOf(gui.read(), 'selected');
	const oldClaim = dispatchOf(gui.read(), 'claimed');
	part.setSchema({ selected: material, claimed: material });
	expect(controls(gui.read())).toMatchObject([{ key: 'selected', kind: 'choice', value: 'clay' }]);
	const current = dispatchOf(gui.read(), 'selected');
	expect(current).not.toBe(previous);
	gui.input(previous, 3, true);
	gui.input(oldClaim, 3, true);
	expect(part.writes).toEqual([]);
	gui.input(current, 'wood', true);
	expect(part.target.read().selected).toBe('wood');
	part.setSchema({ selected: height, claimed: height });
	expect(gui.controller(part.target, 'claimed')).toBe(claimed);
	expect(dispatchOf(gui.read(), 'claimed')).not.toBe(oldClaim);
});
