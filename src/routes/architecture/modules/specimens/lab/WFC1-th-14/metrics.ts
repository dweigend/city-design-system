import {
	cellIndex,
	cells,
	countPairs,
	countWindows,
	directions,
	fullZone,
	inZone,
	isSolid,
	offset,
	target,
	tiles,
	type Grid,
	type Tile,
	type ZoneZ
} from './extract';
import type { SeedRun } from './pair-wfc';
import { readSilhouettes, silhouetteIou } from './silhouette';

export function mean(values: readonly number[]) {
	return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function median(values: readonly number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? sorted[middle]
		: mean(sorted.slice(Math.max(0, middle - 1), middle + 1));
}

function measure(values: readonly number[], smallerIsBetter = false) {
	return {
		median: median(values),
		best: values.length ? (smallerIsBetter ? Math.min(...values) : Math.max(...values)) : null
	};
}

export function occupancyIou(a: Grid, b: Grid, labelExact = false, zone = fullZone): number {
	let intersection = 0;
	let union = 0;
	for (const [index, cell] of cells.entries()) {
		if (!inZone(cell, zone)) continue;
		const aSolid = isSolid(a[index]);
		const bSolid = isSolid(b[index]);
		if (aSolid && bSolid && (!labelExact || a[index] === b[index])) intersection++;
		if (aSolid || bSolid) union++;
	}
	return union ? intersection / union : 1;
}

function components(grid: Grid, zone: ZoneZ) {
	const remaining = new Set(
		cells.flatMap((cell, index) => (inZone(cell, zone) && isSolid(grid[index]) ? [index] : []))
	);
	let count = 0;
	let floating = 0;
	for (const start of remaining) {
		count++;
		remaining.delete(start);
		const queue = [start];
		let grounded = false;
		for (const index of queue) {
			const cell = cells[index];
			if (cell[2] === zone[0]) grounded = true;
			for (const delta of directions) {
				const next = cellIndex(offset(cell, delta));
				if (remaining.delete(next)) queue.push(next);
			}
		}
		if (!grounded) floating++;
	}
	return { count, floating };
}

function tv(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) {
	const sum = (counts: ReadonlyMap<string, number>) =>
		[...counts.values()].reduce((acc, n) => acc + n, 0);
	const totalA = sum(a);
	const totalB = sum(b);
	if (!totalA || !totalB) return totalA === totalB ? 0 : 1;

	let distance = 0;
	for (const key of new Set([...a.keys(), ...b.keys()]))
		distance += Math.abs((a.get(key) ?? 0) / totalA - (b.get(key) ?? 0) / totalB);
	return distance / 2;
}

function directedCounts(grid: Grid, zone: ZoneZ) {
	return new Map(
		countPairs(grid, true, zone).flatMap((counts, axis) =>
			[...counts].map(([key, count]) => [`${axis}:${key}`, count] as const)
		)
	);
}

function storeyShares(grid: Grid, z: number) {
	const layer = grid.slice(z * 25, (z + 1) * 25);
	return tiles.map((tile) => layer.filter((label) => label === tile).length / layer.length);
}

function airShare(grid: Grid, zone: ZoneZ) {
	let air = 0;
	let total = 0;
	for (const [index, cell] of cells.entries())
		if (inZone(cell, zone)) {
			total++;
			if (grid[index] === 'air') air++;
		}
	return air / total;
}

function bandAccuracy(grid: Grid, zone: ZoneZ) {
	let correct = 0;
	let solids = 0;
	for (const [index, cell] of cells.entries()) {
		if (!inZone(cell, zone) || !isSolid(grid[index])) continue;
		const z = cell[2];
		const expected: Tile = z < 2 ? 'plinth' : z < 5 ? 'band' : 'upper';
		if (grid[index] === expected) correct++;
		solids++;
	}
	return solids ? correct / solids : null;
}

function diversity(grids: readonly Grid[], zone: ZoneZ) {
	const distances: number[] = [];
	for (const [i, grid] of grids.entries())
		for (const other of grids.slice(i + 1))
			distances.push(1 - occupancyIou(grid, other, false, zone));
	return median(distances);
}

function countEvents(runs: readonly SeedRun[], key: 'contradictions' | 'budgetAborts') {
	return {
		total: runs.reduce((sum, run) => sum + run[key], 0),
		seedsAffected: runs.filter((run) => run[key] > 0).map(({ seed }) => seed)
	};
}

export function evaluateBatch(runs: readonly SeedRun[], { zoneZ }: { zoneZ?: ZoneZ } = {}) {
	const zone = zoneZ ?? fullZone;
	if (!zone.every(Number.isInteger) || zone[0] < 0 || zone[1] > 9 || zone[0] > zone[1])
		throw new RangeError('Expected an inclusive storey interval within 0..9');

	const zoneKey = (grid: Grid) => grid.slice(zone[0] * 25, (zone[1] + 1) * 25).join(',');
	const targetKey = zoneKey(target.grid);
	const targetPairs = directedCounts(target.grid, zone);
	const targetWindows = countWindows(target.grid, true, zone);
	const targetSilhouettes = readSilhouettes(target.grid, zone);
	const storeys = Array.from({ length: zone[1] - zone[0] + 1 }, (_, i) => zone[0] + i);
	const targetShares = storeys.map((z) => storeyShares(target.grid, z));
	const valid = runs.flatMap((run) => (run.ok && run.grid ? [{ ...run, grid: run.grid }] : []));
	const geometries = new Set(valid.map(({ grid }) => zoneKey(grid)));

	const perRun = valid.map(({ seed, grid }) => {
		const [oblique, side] = readSilhouettes(grid, zone).map((mask, i) =>
			silhouetteIou(mask, targetSilhouettes[i])
		);
		const solidCells = cells.filter((cell, index) => inZone(cell, zone) && isSolid(grid[index]));
		return {
			seed,
			components: components(grid, zone),
			solidVoxelCount: solidCells.length,
			maxZ: solidCells.at(-1)?.[2] ?? null,
			exactCopy: zoneKey(grid) === targetKey,
			airShare: airShare(grid, zone),
			pairTV: tv(directedCounts(grid, zone), targetPairs),
			win2TV: tv(countWindows(grid, true, zone), targetWindows),
			storeyShares: storeys.map((z) => storeyShares(grid, z)),
			bandOrderAccuracy: bandAccuracy(grid, zone),
			silhouetteIou: { oblique, side, mean: (oblique + side) / 2 },
			occupancyIou: {
				binary: occupancyIou(grid, target.grid, false, zone),
				labelExact: occupancyIou(grid, target.grid, true, zone)
			}
		};
	});

	const airShares = perRun.map((run) => run.airShare);
	return {
		zoneZ,
		runCount: runs.length,
		valid: valid.length,
		contradictions: countEvents(runs, 'contradictions'),
		budgetAborts: countEvents(runs, 'budgetAborts'),
		emptyCount: perRun.filter(({ components }) => components.count === 0).length,
		fragmentedCount: perRun.filter(
			({ components }) => components.count > 1 || components.floating > 0
		).length,
		uniqueGeometries: geometries.size,
		exactCopies: perRun.filter(({ exactCopy }) => exactCopy).length,
		uniqueVariants: geometries.size - Number(geometries.has(targetKey)),
		airShare: {
			target: airShare(target.grid, zone),
			mean: mean(airShares),
			median: median(airShares)
		},
		pairTV: measure(
			perRun.map((run) => run.pairTV),
			true
		),
		win2TV: measure(
			perRun.map((run) => run.win2TV),
			true
		),
		storeys: storeys.map((z, i) => {
			const target = targetShares[i];
			const l1 = mean(
				perRun.map(({ storeyShares }) =>
					storeyShares[i].reduce((sum, share, tile) => sum + Math.abs(share - target[tile]), 0)
				)
			);
			return {
				z,
				target,
				meanShares: tiles.map((_, tile) => mean(perRun.map((run) => run.storeyShares[i][tile]))),
				meanL1: l1,
				meanTV: l1 === null ? null : l1 / 2
			};
		}),
		bandOrderAccuracy: mean(
			perRun.flatMap((run) => (run.bandOrderAccuracy === null ? [] : [run.bandOrderAccuracy]))
		),
		silhouetteIou: {
			oblique: measure(perRun.map((run) => run.silhouetteIou.oblique)),
			side: measure(perRun.map((run) => run.silhouetteIou.side)),
			mean: measure(perRun.map((run) => run.silhouetteIou.mean))
		},
		occupancyIou: {
			binary: measure(perRun.map((run) => run.occupancyIou.binary)),
			labelExact: measure(perRun.map((run) => run.occupancyIou.labelExact))
		},
		diversity: {
			full: diversity(
				valid.map(({ grid }) => grid),
				fullZone
			),
			...(zoneZ && {
				zone: diversity(
					valid.map(({ grid }) => grid),
					zoneZ
				)
			})
		},
		runStatus: runs.map(({ grid: _grid, ...status }) => status),
		perRun
	};
}
