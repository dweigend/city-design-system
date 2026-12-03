// A page reads the controller to decide what each row shows and whether a stage is mounted.
// These tests pin those readings through the entry; the pictures themselves need a browser.
import { expect, test } from 'bun:test';
import { example } from './example';
import { createStageStills, type StillScene } from './index';

const scene: StillScene = { drawables: [], view: 'plan', display: 'normal', label: 'Fixture' };

function loaded() {
	const stills = createStageStills(['a', 'b']);
	stills.setNear(true);
	stills.setScene('a', scene);
	stills.setScene('b', scene);
	return stills;
}

test('plays the fixed visit from idle to the released still', () => {
	const pending = { ground: 'pending', water: 'pending', strip: 'pending' } as const;
	const loaded = { ...pending, strip: 'failed' } as const;
	const warming = { phase: 'warming', live: undefined, states: loaded } as const;
	expect(example()).toEqual({
		idle: { phase: 'idle', live: undefined, states: pending },
		warming,
		live: { phase: 'live', live: 'water', states: { ...loaded, water: 'live' } },
		released: warming
	});
});

test('out of reach nothing starts and no still goes live', () => {
	const stills = createStageStills(['a', 'b']);
	stills.setScene('a', scene);
	stills.activate('a');
	expect(stills.phase).toBe('idle');
	expect(stills.live).toBeUndefined();
	expect(stills.stage).toBeUndefined();
});

test('holds at most one live still', () => {
	const stills = loaded();
	stills.activate('a');
	stills.activate('b');
	expect(stills.live).toBe('b');
	expect(stills.states).toEqual({ a: 'pending', b: 'live' });
});

test('focus leaving a frame ends only the live view of that still', () => {
	const stills = loaded();
	stills.activate('b');
	// The stage moved from a to b: the blur of its canvas in a must not end b.
	stills.leave('a');
	expect(stills.live).toBe('b');
	stills.leave('b');
	expect(stills.live).toBeUndefined();
	expect(stills.phase).toBe('warming');
});

test('a still whose scene failed keeps its row and takes no stage', () => {
	const stills = createStageStills(['a', 'b']);
	stills.setNear(true);
	stills.setScene('a', new Error('No valley'));
	stills.activate('a');
	expect(stills.states.a).toBe('failed');
	expect(stills.live).toBeUndefined();
	expect(() => stills.setScene('missing', scene)).toThrow(RangeError);
});

test('leaving reach returns the live still to its image', () => {
	const stills = loaded();
	stills.activate('a');
	stills.setNear(false);
	expect(stills.live).toBeUndefined();
	// Back in reach before the grace time ends, so no release timer stays behind.
	stills.setNear(true);
	expect(stills.phase).toBe('warming');
});

test('without WebGPU every still loses its view and no stage is offered', () => {
	const stills = loaded();
	stills.activate('a');
	stills.onUnavailable();
	expect(stills.phase).toBe('unavailable');
	expect(stills.live).toBeUndefined();
	expect(stills.stage).toBeUndefined();
});

test('every stage of the stills takes its turn in one device slot', async () => {
	const { slot } = createStageStills(['a']);
	const first = slot.take();
	let open = false;
	void slot.take().ready.then(() => (open = true));
	await new Promise((resolve) => setTimeout(resolve));
	expect(open).toBe(false);
	first.close();
	await new Promise((resolve) => setTimeout(resolve));
	expect(open).toBe(true);
});
