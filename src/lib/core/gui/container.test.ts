import { expect, test } from 'bun:test';
import { createContainer, createPart, dispatchOf, height } from './fixtures.test';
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
