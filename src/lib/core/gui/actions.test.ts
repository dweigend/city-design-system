import { expect, test } from 'bun:test';
import { controls, createContainer, createPart, dispatchOf, height, show } from './fixtures.test';
import { createGui } from './index';

test('target and inline actions can be named dynamically, hidden and disabled', () => {
	const calls: string[] = [];
	const { target } = createPart(
		{ height },
		{
			id: 'house',
			actions: {
				reroll: { label: 'Reroll', run: () => calls.push('reroll') }
			}
		}
	);
	const gui = createGui();
	const folder = gui.addFolder('House');
	const reroll = folder.addAction(target, 'reroll');
	let dirty = false;
	const save = folder
		.addAction('Save', () => calls.push('save'))
		.name(() => (dirty ? 'Save*' : 'Save'));
	const actions = () => gui.read().folders.flatMap(({ actions }) => actions);
	expect(actions().map(({ label }) => label)).toEqual(['Reroll', 'Save']);
	const [rerollId, saveId] = actions().map(({ dispatchId }) => dispatchId);
	dirty = true;
	expect(actions()[1]?.label).toBe('Save*');
	reroll.disable();
	save.hide();
	gui.trigger(rerollId);
	gui.trigger(saveId);
	expect(calls).toEqual([]);
	expect(actions()).toMatchObject([{ label: 'Reroll', disabled: true }]);
	reroll.enable();
	save.show();
	gui.trigger(rerollId);
	gui.trigger(saveId);
	expect(calls).toEqual(['reroll', 'save']);
});

test('layers reflect membership, initial open state, schema changes and default actions', () => {
	let resets = 0;
	const house = createPart(
		{ height: { ...height, group: 'Dimensions' } },
		{
			id: 'house',
			label: 'House',
			actions: { Reset: () => resets++ }
		}
	);
	const roof = createPart({ show }, { id: 'roof', label: 'Roof' });
	const scene = createContainer([{ gui: house.target }, { gui: roof.target, implicit: true }]);
	const gui = createGui(scene.container);
	const folders = () =>
		gui.read().folders.map(({ id, label, defaultOpen }) => [id, label, defaultOpen]);
	expect(folders()).toEqual([
		['house', 'House', true],
		['roof', 'Roof', false]
	]);
	const resetId = gui.read().folders[0]?.actions[0]?.dispatchId ?? '';
	gui.trigger(resetId);
	expect(resets).toBe(1);
	const roofId = dispatchOf(gui.read(), 'show');
	const wall = createPart({ show }, { id: 'wall', label: 'Wall' });
	let notifications = 0;
	gui.subscribe(() => notifications++);
	scene.setChildren([{ gui: house.target }, { gui: wall.target }]);
	expect(folders()).toEqual([
		['house', 'House', true],
		['wall', 'Wall', true]
	]);
	expect(roof.listeners.size).toBe(0);
	gui.input(roofId, false, true);
	expect(roof.writes).toEqual([]);
	house.setSchema({ height, roof: show });
	expect(controls(gui.read()).map(({ key }) => key)).toEqual(['height', 'roof', 'show']);
	house.target.set({ height: 3 });
	expect(controls(gui.read())[0]?.value).toBe(3);
	scene.setChildren([{ gui: wall.target }]);
	gui.trigger(resetId);
	expect(resets).toBe(1);
	expect(notifications).toBe(4);
});

test('delete unsubscribes from the container and each target and invalidates dispatch', () => {
	let resets = 0;
	const layer = createPart({ height }, { id: 'layer', actions: { Reset: () => resets++ } });
	const manual = createPart({ show }, { id: 'manual' });
	const scene = createContainer([{ gui: layer.target }]);
	const gui = createGui(scene.container).add(manual.target);
	const inputId = dispatchOf(gui.read(), 'height');
	const actionId = gui.read().folders[0]?.actions[0]?.dispatchId ?? '';
	let notifications = 0;
	gui.subscribe(() => notifications++);
	gui.delete();
	expect(scene.listeners.size).toBe(0);
	expect(layer.listeners.size).toBe(0);
	expect(manual.listeners.size).toBe(0);
	gui.input(inputId, 8, true);
	gui.trigger(actionId);
	scene.setChildren([]);
	expect(layer.writes).toEqual([]);
	expect(resets).toBe(0);
	expect(notifications).toBe(0);
	expect(gui.read().folders).toEqual([]);
});

test('container order follows children and a replacement wrapper preserves active dispatch', () => {
	const a = createPart({ height }, { id: 'a', label: 'A' });
	const b = createPart({ height }, { id: 'b', label: 'B' });
	const scene = createContainer([{ gui: a.target }, { gui: b.target }]);
	const gui = createGui(scene.container);
	const layers = () => gui.read().folders.map(({ label }) => label);
	const controller = gui.controller(a.target, 'height');
	const drag = gui.read().folders[0]?.controls[0]?.dispatchId ?? '';
	gui.input(drag, 2, false);
	scene.setChildren([{ gui: b.target }, { gui: a.target }]);
	expect(layers()).toEqual(['B', 'A']);
	let subscriptions = 0;
	const wrapper = {
		...a.target,
		subscribe(fn: () => void) {
			subscriptions++;
			return a.target.subscribe(fn);
		}
	};
	scene.setChildren([{ gui: b.target }, { gui: wrapper }]);
	expect(subscriptions).toBe(1);
	expect(gui.controller(wrapper, 'height')).toBe(controller);
	expect(a.listeners.size).toBe(1);
	gui.input(drag, 3, false);
	expect(a.writes).toEqual([
		{ patch: { height: 2 }, final: false },
		{ patch: { height: 3 }, final: false }
	]);
	scene.setChildren([{ gui: b.target }]);
	expect(a.listeners.size).toBe(0);
	scene.setChildren([{ gui: a.target }, { gui: b.target }]);
	expect(layers()).toEqual(['A', 'B']);
	scene.setChildren([{ gui: b.target }]);
	gui.addFolder('a').addAction('Keep', () => {});
	scene.setChildren([{ gui: a.target }, { gui: b.target }]);
	expect(layers()).toEqual(['A', 'B', 'a']);
	expect(new Set(gui.read().folders.map(({ id }) => id)).size).toBe(3);
	scene.setChildren([{ gui: b.target }]);
	expect(layers()).toEqual(['B', 'a']);
	expect(gui.read().folders[1]?.id).toBe('a');
});

test('manual actions go dormant when a wrapper drops the key and revive with new dispatch', () => {
	const calls: string[] = [];
	const first = createPart({}, { id: 'part', actions: { apply: () => calls.push('old') } });
	const absent = createPart({}, { id: first.target.id });
	const returned = createPart(
		{},
		{ id: first.target.id, actions: { apply: () => calls.push('new') } }
	);
	const scene = createContainer([{ gui: first.target }]);
	const gui = createGui(scene.container);
	const manual = gui.addFolder('Manual');
	const action = manual.addAction(first.target, 'apply').name('Apply changes');
	const read = () => gui.read().folders.find(({ label }) => label === 'Manual')?.actions[0];
	const old = read()?.dispatchId ?? '';
	scene.setChildren([{ gui: absent.target }]);
	gui.trigger(old);
	expect(read()).toBeUndefined();
	scene.setChildren([{ gui: returned.target }]);
	expect(read()).toMatchObject({ label: 'Apply changes' });
	const current = read()?.dispatchId ?? '';
	expect(current).not.toBe(old);
	gui.trigger(old);
	gui.trigger(current);
	expect(calls).toEqual(['new']);
	expect(manual.addAction(returned.target, 'apply')).toBe(action);
});

test('target and inline action IDs are unique across folders', () => {
	const part = createPart({}, { id: 'Shared', actions: { '0': () => {} } });
	const gui = createGui();
	gui.addFolder('Shared').addAction('Inline', () => {});
	gui.addFolder('First').addAction(part.target, '0');
	gui.addFolder('Second').addAction(part.target, '0');
	const ids = gui.read().folders.flatMap(({ actions }) => actions.map(({ id }) => id));
	expect(ids).toHaveLength(3);
	expect(new Set(ids).size).toBe(3);
});
