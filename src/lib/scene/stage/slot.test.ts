// A page may hold two WebGPU devices. A stage that is replaced in place must therefore wait for
// the deletion of its predecessor, or a third device lives until that deletion ends.
import { expect, test } from 'bun:test';
import { createStageSlot } from './index';

function deferred() {
	let settle: { resolve: () => void; reject: (reason: Error) => void } | undefined;
	const promise = new Promise<void>((resolve, reject) => (settle = { resolve, reject }));
	if (!settle) throw new Error('Promise executor did not run');
	return { promise, ...settle };
}

/** Lets every already settled promise run its reactions. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

function watch(ready: Promise<void>) {
	const seen = { open: false };
	void ready.then(() => (seen.open = true));
	return seen;
}

test('the first stage of a slot opens at once', async () => {
	const first = watch(createStageSlot().take().ready);
	await settled();
	expect(first.open).toBe(true);
});

test('the next stage opens only after the deletion of the last one ended', async () => {
	const slot = createStageSlot();
	const first = slot.take();
	const second = watch(slot.take().ready);
	await settled();
	expect(second.open).toBe(false);

	const deletion = deferred();
	first.close(deletion.promise);
	await settled();
	expect(second.open).toBe(false);

	deletion.resolve();
	await settled();
	expect(second.open).toBe(true);
});

test('stages open one after another in the order they asked', async () => {
	const slot = createStageSlot();
	const turns = [slot.take(), slot.take(), slot.take()];
	const seen = turns.map(({ ready }) => watch(ready));
	const open = () => seen.map((turn) => turn.open);
	await settled();
	expect(open()).toEqual([true, false, false]);
	// A later stage that gives up early still waits for the stage before it.
	turns[1].close();
	await settled();
	expect(open()).toEqual([true, false, false]);
	turns[0].close();
	await settled();
	expect(open()).toEqual([true, true, true]);
});

test('a deletion that fails frees the slot', async () => {
	const slot = createStageSlot();
	const deletion = deferred();
	slot.take().close(deletion.promise);
	const next = watch(slot.take().ready);
	deletion.reject(new Error('Device lost'));
	await settled();
	expect(next.open).toBe(true);
});
