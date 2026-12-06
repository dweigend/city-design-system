import { expect, test } from 'bun:test';
import { runChannelContinuation, runChannelMigration } from './index';
import { readStorage } from './history';
import type { Journal } from './journal';

function countNewNodes(journal: Journal<unknown>, known: Set<object>) {
	type Block = NonNullable<Journal<unknown>['head']>;
	function countTree(node: Block['tree'] | undefined): number {
		if (!node || known.has(node)) return 0;
		known.add(node);
		return 1 + countTree(node.left) + countTree(node.right);
	}
	let count = 0;
	for (let block = journal.head; block && !known.has(block); block = block.next) {
		known.add(block);
		count += 1 + countTree(block.tree);
	}
	return count;
}

test('100 and 200 one-step continuations append only new journal nodes and keyframes', () => {
	const step = 2.5;
	const options = {
		xy: [0, 0, 200, 30, 400, 90, 600, 80, 800, 0],
		width: 50,
		depth: 2,
		startYear: 0,
		endYear: step
	};
	let current = runChannelMigration(options);
	const known = new Set<object>();
	countNewNodes(readStorage(current).timeline.steps, known);
	const work = [];
	for (const steps of [100, 200]) {
		let frames = 0;
		let keyframes = 0;
		for (let i = 0; i < steps; i++) {
			current = runChannelContinuation(current, current.endYear + step);
			const { timeline } = readStorage(current);
			frames += countNewNodes(timeline.steps, known);
			keyframes += countNewNodes(timeline.intervals, known);
		}
		work.push({ frames, keyframes });
	}
	expect(work).toEqual([
		{ frames: 200, keyframes: 20 },
		{ frames: 400, keyframes: 40 }
	]);
	expect(current.intervals).toEqual(
		runChannelMigration({ ...options, endYear: 301 * step }).intervals
	);
});
