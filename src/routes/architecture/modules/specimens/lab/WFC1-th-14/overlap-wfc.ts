import { Random } from '../../../../../../lib/core/random';
import {
	cellIndex,
	cells,
	directions,
	offset,
	target,
	tiles,
	type Cell,
	type Label,
	type Tile
} from './extract';
import type { FixedCells, RunResult } from './pair-wfc';

export const overlapBudget = { maxAttempts: 8, maxDecisions: 2000 } as const;

const width = 6;
const height = 11;
const area = width * width;
const slots: Cell[] = Array.from({ length: area * height }, (_, i) => [
	i % width,
	Math.floor(i / width) % width,
	Math.floor(i / area)
]);
// Extraction orders corners by x, then y, then z, with x varying fastest.
const corners: Cell[] = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2]);
const patterns = Array.from(target.windowCounts, ([key, weight]) => ({
	labels: key.split(':') as Label[],
	weight,
	weightedLog: weight * Math.log(weight)
}));
const wordCount = Math.ceil(patterns.length / 32);

function slotIndex([x, y, z]: Cell): number {
	return x >= 0 && x < width && y >= 0 && y < width && z >= 0 && z < height
		? x + width * y + area * z
		: -1;
}

function includePattern(mask: Uint32Array, start: number, pattern: number) {
	mask[start + (pattern >>> 5)] |= 1 << (pattern & 31);
}

function face(labels: Label[], axis: number, side: number): string {
	return labels.filter((_, corner) => ((corner >> axis) & 1) === side).join(':');
}

const compatibility = directions.map((_, direction) => {
	const axis = direction % 3;
	const outgoingSide = direction < 3 ? 1 : 0;
	const incoming = patterns.map(({ labels }) => face(labels, axis, 1 - outgoingSide));
	const masks = new Uint32Array(patterns.length * wordCount);
	for (const [from, { labels }] of patterns.entries()) {
		const outgoing = face(labels, axis, outgoingSide);
		for (const [to, key] of incoming.entries())
			if (outgoing === key) includePattern(masks, from * wordCount, to);
	}
	return masks;
});

const neighbors = slots.map((slot) => directions.map((delta) => slotIndex(offset(slot, delta))));
const slotCorners = slots.map(([x, y, z]) =>
	corners.map((delta) => {
		const position = offset([x - 3, y - 3, z - 1], delta);
		const [px, py, pz] = position;
		const playable = cellIndex(position);
		return { playable, padded: px + 3 + 7 * (py + 3) + 49 * (pz + 1), ground: pz === -1 };
	})
);

function initialDomains(fixedCells?: FixedCells): Uint32Array {
	for (const [index, tile] of fixedCells ?? [])
		if (!Number.isInteger(index) || index < 0 || index >= cells.length || !tiles.includes(tile))
			throw new RangeError(`Invalid fixed cell ${index}: ${tile}`);

	const domains = new Uint32Array(slots.length * wordCount);
	for (const [slot, positions] of slotCorners.entries()) {
		const required = positions.map(({ playable, ground }) => {
			// Ground takes precedence at the perimeter of the bottom layer.
			if (ground) return 'ground';
			return playable < 0 ? 'air' : fixedCells?.get(playable);
		});
		for (const [pattern, { labels }] of patterns.entries())
			if (
				required.every((label, i) =>
					label === undefined ? labels[i] !== 'ground' : labels[i] === label
				)
			)
				includePattern(domains, slot * wordCount, pattern);
	}
	return domains;
}

function lowestBitIndex(bits: number): number {
	return 31 - Math.clz32(bits & -bits);
}

function domainHasPattern(domains: Uint32Array, start: number): boolean {
	for (let word = 0; word < wordCount; word++) if (domains[start + word]) return true;
	return false;
}

/** Revisit every outgoing arc of a changed domain until all neighbors have support. */
function propagate(domains: Uint32Array, queue: number[]): boolean {
	const queued = new Uint8Array(slots.length);
	for (const slot of queue) {
		if (!domainHasPattern(domains, slot * wordCount)) return false;
		queued[slot] = 1;
	}
	const supported = new Uint32Array(wordCount);
	for (let head = 0; head < queue.length; head++) {
		const slot = queue[head];
		queued[slot] = 0;
		for (const [direction, adjacent] of neighbors[slot].entries()) {
			if (adjacent < 0) continue;
			const masks = compatibility[direction];
			supported.fill(0);
			for (let word = 0; word < wordCount; word++) {
				for (let bits = domains[slot * wordCount + word]; bits; bits &= bits - 1) {
					const start = (32 * word + lowestBitIndex(bits)) * wordCount;
					for (let i = 0; i < wordCount; i++) supported[i] |= masks[start + i];
				}
			}
			let changed = false;
			let nonempty = false;
			for (let word = 0; word < wordCount; word++) {
				const index = adjacent * wordCount + word;
				const revised = (domains[index] & supported[word]) >>> 0;
				changed ||= revised !== domains[index];
				nonempty ||= revised !== 0;
				domains[index] = revised;
			}
			if (!nonempty) return false;
			if (changed && !queued[adjacent]) {
				queued[adjacent] = 1;
				queue.push(adjacent);
			}
		}
	}
	return true;
}

function selectSlot(domains: Uint32Array, random: Random) {
	let lowest = Infinity;
	let selected = { slot: -1, weight: 0 };
	for (let slot = 0; slot < slots.length; slot++) {
		let count = 0;
		let weight = 0;
		let weightedLog = 0;
		for (let word = 0; word < wordCount; word++) {
			for (let bits = domains[slot * wordCount + word]; bits; bits &= bits - 1) {
				const pattern = patterns[32 * word + lowestBitIndex(bits)];
				count++;
				weight += pattern.weight;
				weightedLog += pattern.weightedLog;
			}
		}
		if (count < 2) continue;
		// One Mulberry32 draw per unresolved slot in x-fastest slot order, as in Pair WFC.
		const score = Math.log(weight) - weightedLog / weight + random.number() * 1e-8;
		if (score >= lowest) continue;
		lowest = score;
		selected = { slot, weight };
	}
	return selected;
}

function collapse(domains: Uint32Array, slot: number, draw: number) {
	const start = slot * wordCount;
	// Pattern IDs follow extraction order (first occurrence in x-fastest window traversal).
	for (let word = 0; word < wordCount; word++) {
		for (let bits = domains[start + word]; bits; bits &= bits - 1) {
			const pattern = 32 * word + lowestBitIndex(bits);
			draw -= patterns[pattern].weight;
			if (draw >= 0) continue;
			domains.fill(0, start, start + wordCount);
			includePattern(domains, start, pattern);
			return;
		}
	}
	throw new RangeError('Cannot sample the window domain');
}

function readGrid(domains: Uint32Array): Tile[] {
	const padded: (Label | undefined)[] = new Array(7 * 7 * 12);
	const grid: Tile[] = cells.map(() => 'air');
	for (const [slot, positions] of slotCorners.entries()) {
		let pattern = -1;
		for (let word = 0; word < wordCount; word++) {
			const bits = domains[slot * wordCount + word];
			if (!bits) continue;
			if (pattern !== -1 || bits & (bits - 1)) throw new Error('Uncollapsed window');
			pattern = 32 * word + lowestBitIndex(bits);
		}
		if (pattern < 0) throw new Error('Empty window domain');
		for (const [i, position] of positions.entries()) {
			const label = patterns[pattern].labels[i];
			const previous = padded[position.padded];
			if (previous !== undefined && previous !== label)
				throw new Error(`Overlapping windows disagree at padded cell ${position.padded}`);
			padded[position.padded] = label;
			if (position.playable < 0) continue;
			if (label === 'ground') throw new Error('Ground in playable volume');
			grid[position.playable] = label;
		}
	}
	return grid;
}

export function solveOverlapWfc(
	seed: number,
	{ fixedCells }: { fixedCells?: FixedCells } = {}
): RunResult {
	const { maxAttempts, maxDecisions } = overlapBudget;
	const random = Random.create({ seed });
	const initial = initialDomains(fixedCells);
	let decisionsTotal = 0;
	let contradictions = 0;
	let budgetAborts = 0;
	let status: RunResult['status'] = 'budget';

	// Retries reset domains and continue the seed's stream, matching Pair WFC.
	for (let attemptsUsed = 1; attemptsUsed <= maxAttempts; attemptsUsed++) {
		const domains = initial.slice();
		let consistent = propagate(
			domains,
			slots.map((_, index) => index)
		);
		let decisions = 0;
		while (consistent) {
			const { slot, weight } = selectSlot(domains, random);
			if (slot < 0) {
				return {
					ok: true,
					grid: readGrid(domains),
					attemptsUsed,
					decisionsTotal,
					contradictions,
					budgetAborts,
					status: 'ok'
				};
			}
			if (decisions >= maxDecisions) break;
			collapse(domains, slot, random.number() * weight);
			decisions++;
			decisionsTotal++;
			consistent = propagate(domains, [slot]);
		}
		if (consistent) {
			budgetAborts++;
			status = 'budget';
		} else {
			contradictions++;
			status = 'contradiction';
		}
	}
	return {
		ok: false,
		grid: null,
		attemptsUsed: maxAttempts,
		decisionsTotal,
		contradictions,
		budgetAborts,
		status
	};
}
