import { expect, test } from 'bun:test';
import { createContainer, createPart, dispatchOf, height, show } from './fixtures.test';
import { createGui } from './index';

test.each(['first child', 'new child', 'same-ID replacement'] as const)(
	'a failing subscription during a %s switch preserves the previous layer',
	(change) => {
		const previous = createPart({ height }, { id: 'previous' });
		const prepared = createPart(
			{ height },
			{ id: change === 'same-ID replacement' ? previous.target.id : 'prepared' }
		);
		const failing = createPart({ height }, { id: 'failing' });
		const scene = createContainer([{ gui: previous.target }]);
		const gui = createGui(scene.container);
		const before = gui.read();
		const dispatchId = dispatchOf(before, 'height');
		let notifications = 0;
		gui.subscribe(() => notifications++);

		expect(() =>
			scene.setChildren([
				...(change === 'first child' ? [] : [{ gui: prepared.target }]),
				{
					gui: {
						...failing.target,
						subscribe() {
							throw new Error('Child subscription failed');
						}
					}
				}
			])
		).toThrow('Child subscription failed');
		expect(gui.read()).toEqual(before);
		expect(notifications).toBe(0);
		expect(prepared.listeners.size).toBe(0);
		expect(previous.listeners.size).toBe(1);
		previous.target.set({ height: 2 });
		expect(notifications).toBe(1);
		gui.input(dispatchId, 3, true);
		expect(previous.target.read().height).toBe(3);
		gui.delete();
	}
);

test('a failing schema read preserves a removed layer and its manual binding', () => {
	const child = createPart({ height, show });
	const replacement = createPart({ height }, { id: 'replacement' });
	let fail = false;
	const target = {
		...child.target,
		schema() {
			if (fail) {
				fail = false;
				throw new Error('Child schema failed');
			}
			return child.target.schema();
		}
	};
	const scene = createContainer([{ gui: target }]);
	const gui = createGui(scene.container);
	gui.add(target, 'height');
	const before = gui.read();
	let notifications = 0;
	gui.subscribe(() => notifications++);

	fail = true;
	expect(() => scene.setChildren([{ gui: replacement.target }])).toThrow('Child schema failed');
	expect(gui.read()).toEqual(before);
	expect(notifications).toBe(0);
	expect(scene.listeners.size).toBe(1);
	expect(child.listeners.size).toBe(1);
	expect(replacement.listeners.size).toBe(0);
	gui.input(dispatchOf(before, 'show'), false, true);
	gui.input(dispatchOf(before, 'height'), 3, true);
	expect(child.target.read()).toEqual({ show: false, height: 3 });
	gui.delete();
});
