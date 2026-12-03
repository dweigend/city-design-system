// The entry also exports Svelte files that Bun cannot load, so the contract reads the queue it
// re-exports. The queue decides everything the browser controller then carries out.
import { expect, test } from 'bun:test';
import { example } from './stage-stills-example';
import { createStillQueue } from './queue';

const ids = ['a', 'b', 'c'];

function warmed(attempts = 2) {
	const queue = createStillQueue(ids, attempts);
	queue.setNear(true);
	for (const id of ids) queue.setScene(id, true);
	return queue;
}

function captureAll(queue: ReturnType<typeof createStillQueue>) {
	const order: string[] = [];
	for (let id = queue.read().capture; id !== undefined; id = queue.read().capture) {
		order.push(id);
		queue.render(id, true);
	}
	return order;
}

test('plays the fixed visit from idle to released', () => {
	expect(example()).toEqual({
		phases: [
			'idle',
			'warming',
			'warming',
			'warming',
			'warming',
			'warming',
			'ready',
			'live',
			'ready',
			'released'
		],
		captured: ['ground', 'water'],
		states: { ground: 'still', water: 'still', strip: 'failed' }
	});
});

test('costs nothing before the stills come within reach', () => {
	const queue = createStillQueue(ids, 2);
	for (const id of ids) queue.setScene(id, true);
	expect(queue.read()).toMatchObject({ phase: 'idle', mounted: false, target: undefined });
	queue.activate('a');
	expect(queue.read().live).toBeUndefined();
});

test('captures one still per rendered frame in the order of the ids', () => {
	const queue = warmed();
	expect(queue.read()).toMatchObject({ phase: 'warming', mounted: true, capture: 'a' });
	queue.render('b', true);
	expect(queue.read().capture).toBe('a');
	queue.render('a', true);
	expect(queue.read()).toMatchObject({ capture: 'b', states: { a: 'still', b: 'pending' } });
	expect(captureAll(queue)).toEqual(['b', 'c']);
	expect(queue.read()).toMatchObject({ phase: 'ready', mounted: true, target: undefined });
});

test('holds at most one live still and returns the others to their images', () => {
	const queue = warmed();
	captureAll(queue);
	queue.activate('b');
	queue.activate('c');
	const { states, live, target, phase } = queue.read();
	expect({ live, target, phase }).toEqual({ live: 'c', target: 'c', phase: 'live' });
	expect(Object.values(states).filter((state) => state === 'live')).toHaveLength(1);
	expect(states.b).toBe('still');
	queue.release();
	expect(queue.read()).toMatchObject({ phase: 'ready', states: { c: 'still' } });
});

test('a live still takes the stage before the remaining captures', () => {
	const queue = warmed();
	queue.render('a', true);
	queue.activate('c');
	expect(queue.read()).toMatchObject({ target: 'c', capture: undefined });
	queue.release();
	expect(captureAll(queue)).toEqual(['b', 'c']);
});

test('releases the parked stage only after the grace time out of reach', () => {
	const queue = warmed();
	captureAll(queue);
	queue.expire();
	expect(queue.read().phase).toBe('ready');
	queue.activate('a');
	queue.setNear(false);
	expect(queue.read()).toMatchObject({ phase: 'ready', live: undefined, mounted: true });
	queue.expire();
	expect(queue.read()).toMatchObject({ phase: 'released', mounted: false });
	expect(queue.read().states).toEqual({ a: 'still', b: 'still', c: 'still' });
	queue.setNear(true);
	expect(queue.read()).toMatchObject({ phase: 'released', mounted: false });
	queue.activate('b');
	expect(queue.read()).toMatchObject({ phase: 'live', mounted: true, target: 'b' });
});

test('takes outdated stills again once they are within reach', () => {
	const queue = warmed();
	captureAll(queue);
	queue.setNear(false);
	queue.expire();
	queue.invalidate();
	expect(queue.read()).toMatchObject({ phase: 'released', capture: undefined });
	expect(queue.read().states.a).toBe('still');
	queue.setNear(true);
	expect(queue.read()).toMatchObject({ phase: 'warming', mounted: true, capture: 'a' });
	expect(captureAll(queue)).toEqual(ids);
});

test('keeps a failed scene local to its still', () => {
	const queue = createStillQueue(ids, 2);
	queue.setNear(true);
	queue.setScene('a', true);
	queue.setScene('b', false);
	queue.setScene('c', true);
	expect(captureAll(queue)).toEqual(['a', 'c']);
	queue.activate('b');
	expect(queue.read()).toMatchObject({
		phase: 'ready',
		states: { a: 'still', b: 'failed', c: 'still' }
	});
});

test('gives up a blank capture after the configured attempts and still goes live', () => {
	const queue = warmed(2);
	queue.render('a', false);
	expect(queue.read().capture).toBe('a');
	queue.render('a', false);
	expect(queue.read()).toMatchObject({ capture: 'b', states: { a: 'blank' } });
	queue.activate('a');
	expect(queue.read().states.a).toBe('live');
	queue.release();
	queue.invalidate();
	expect(queue.read().capture).toBe('a');
});

test('without WebGPU no still gets a stage', () => {
	const queue = warmed();
	queue.fail();
	queue.activate('a');
	expect(queue.read()).toMatchObject({ phase: 'unavailable', mounted: false, target: undefined });
	expect(() => queue.setScene('missing', true)).toThrow(RangeError);
});
