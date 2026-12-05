import { Random } from '../../../../../../lib/core/random';
import {
	cellIndex,
	cells,
	directions,
	offset,
	readLabel,
	target,
	tiles,
	type Grid,
	type Label,
	type Tile
} from './extract';

export const seeds = Array.from({ length: 12 }, (_, seed) => seed);
/** Fixed playable cells keyed by cellIndex([x, y, z]). */
export type FixedCells = ReadonlyMap<number, Tile>;
export type RunResult = {
	ok: boolean;
	grid: Grid | null;
	attemptsUsed: number;
	decisionsTotal: number;
	contradictions: number;
	budgetAborts: number;
	status: 'ok' | 'contradiction' | 'budget';
};
export type SeedRun = RunResult & { seed: number };

const full = (1 << tiles.length) - 1;
const weight = tiles.map((tile) => target.tileCounts[tile]);
const members = Array.from({ length: full + 1 }, (_, mask) =>
	tiles.flatMap((_, tile) => (mask & (1 << tile) ? [tile] : []))
);
const totalWeight = members.map((ids) => ids.reduce((sum, tile) => sum + weight[tile], 0));
const entropy = members.map(
	(ids, mask) =>
		Math.log(totalWeight[mask]) -
		ids.reduce((sum, tile) => sum + weight[tile] * Math.log(weight[tile]), 0) / totalWeight[mask]
);

function supports(direction: number, from: Label, to: Label): boolean {
	const allowed = target.allowedTransitions[direction % 3];
	return allowed.has(direction < 3 ? `${from}:${to}` : `${to}:${from}`);
}

const allowedMasks = directions.map((_, direction) =>
	members.map((ids) =>
		tiles.reduce(
			(mask, to, tile) =>
				ids.some((from) => supports(direction, tiles[from], to)) ? mask | (1 << tile) : mask,
			0
		)
	)
);
const neighbors = cells.map((cell) => directions.map((delta) => cellIndex(offset(cell, delta))));
const boundaryDomains = cells.map((cell, index) =>
	directions.reduce((mask, delta, direction) => {
		if (neighbors[index][direction] >= 0) return mask;
		const shell = readLabel(target.grid, offset(cell, delta));
		return (
			mask &
			tiles.reduce(
				(allowed, from, tile) =>
					supports(direction, from, shell) ? allowed | (1 << tile) : allowed,
				0
			)
		);
	}, full)
);

function validateFixed(fixedCells?: FixedCells) {
	for (const [index, tile] of fixedCells ?? [])
		if (!Number.isInteger(index) || index < 0 || index >= cells.length || !tiles.includes(tile))
			throw new RangeError(`Invalid fixed cell ${index}: ${tile}`);
}

function sample(mask: number, random: Random): number {
	let draw = random.number() * totalWeight[mask];
	for (const tile of members[mask]) {
		draw -= weight[tile];
		if (draw < 0) return tile;
	}
	throw new RangeError('Cannot sample the domain');
}

/** Queue domain changes until every surviving value has support in each neighbor. */
function propagate(domains: number[], queue: number[]): boolean {
	for (let head = 0; head < queue.length; head++) {
		const cell = queue[head];
		if (!domains[cell]) return false;
		for (const [direction, adjacent] of neighbors[cell].entries()) {
			if (adjacent < 0) continue;
			const revised = domains[adjacent] & allowedMasks[direction][domains[cell]];
			if (!revised) return false;
			if (revised === domains[adjacent]) continue;
			domains[adjacent] = revised;
			queue.push(adjacent);
		}
	}
	return true;
}

function selectCell(domains: number[], random: Random): number {
	let candidate = -1;
	let lowest = Infinity;
	for (const [index, mask] of domains.entries()) {
		if (members[mask].length < 2) continue;
		const score = entropy[mask] + random.number() * 1e-8;
		if (score >= lowest) continue;
		candidate = index;
		lowest = score;
	}
	return candidate;
}

export function solvePairWfc(
	seed: number,
	{
		fixedCells,
		maxDecisions = 2000,
		maxAttempts = 8
	}: {
		fixedCells?: FixedCells;
		maxDecisions?: number;
		maxAttempts?: number;
	} = {}
): RunResult {
	validateFixed(fixedCells);
	const random = Random.create({ seed });
	let decisionsTotal = 0;
	let contradictions = 0;
	let budgetAborts = 0;
	let status: RunResult['status'] = 'budget';

	for (let attemptsUsed = 1; attemptsUsed <= maxAttempts; attemptsUsed++) {
		const domains = [...boundaryDomains];
		for (const [index, tile] of fixedCells ?? []) domains[index] &= 1 << tiles.indexOf(tile);

		let consistent = propagate(
			domains,
			cells.map((_, index) => index)
		);
		let decisions = 0;
		while (consistent) {
			const cell = selectCell(domains, random);
			if (cell < 0) {
				const grid = domains.map((mask) => tiles[members[mask][0]]);
				return {
					ok: true,
					grid,
					attemptsUsed,
					decisionsTotal,
					contradictions,
					budgetAborts,
					status: 'ok'
				};
			}
			if (decisions >= maxDecisions) break;
			decisions++;
			decisionsTotal++;
			domains[cell] = 1 << sample(domains[cell], random);
			consistent = propagate(domains, [cell]);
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

export function sampleControl(seed: number, fixedCells?: FixedCells): RunResult {
	validateFixed(fixedCells);
	const random = Random.create({ seed });
	const grid = cells.map((_, index) => fixedCells?.get(index) ?? tiles[sample(full, random)]);
	return {
		ok: true,
		grid,
		attemptsUsed: 1,
		decisionsTotal: cells.length - (fixedCells?.size ?? 0),
		contradictions: 0,
		budgetAborts: 0,
		status: 'ok'
	};
}
