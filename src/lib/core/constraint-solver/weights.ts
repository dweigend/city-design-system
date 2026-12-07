import { defaults } from '../../../config/constraint-solver';
import type { Random } from '../random';

export function isTie(a: number, b: number): boolean {
	return Math.abs(a - b) <= defaults.constraintTieEpsilon * Math.max(Math.abs(a), Math.abs(b));
}

function maxWeight(weights: readonly number[]) {
	let max = 0;
	for (const weight of weights) max = Math.max(max, weight);
	return max;
}

export function effectiveCount(weights: readonly number[]): number {
	let sum = 0;
	let squares = 0;
	const max = maxWeight(weights);
	for (const weight of weights) {
		const scaled = weight / max;
		sum += scaled;
		squares += scaled * scaled;
	}
	return (sum * sum) / squares;
}

// One draw for a choice, none for a forced assignment. Scale before summing to avoid overflow.
export function sampleIndex(weights: readonly number[], random: Random): number {
	if (weights.length === 1) return 0;
	const max = maxWeight(weights);
	const scaled = weights.map((weight) => weight / max);
	let target = random.number() * scaled.reduce((sum, weight) => sum + weight, 0);
	let last = 0;
	for (const [index, weight] of scaled.entries()) {
		if (weight === 0) continue;
		last = index;
		if (target < weight) return index;
		target -= weight;
	}
	return last;
}
