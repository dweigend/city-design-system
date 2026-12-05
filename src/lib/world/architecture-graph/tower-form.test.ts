import { expect, test } from 'bun:test';
import { towerForm } from '../../../config/architecture-growth';
import { measurePolygon } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readClusters, type CellRef } from '../../domain/address-space';
import { TerrainGrid } from '../../domain/terrain-grid';
import { addressSpaceOp, growAlongAxisOp } from './index';

const sizing = { datumZ: 0, levelHeightM: 3, maxLevels: 32 };
const empty = new Map<CellRef, string>();

function hexSite(storeys: number) {
	const grid = TerrainGrid.create({
		variant: 'hex',
		seed: 1201,
		site: { origin: [0, 0], bearing: 0, length: 60, width: 48 },
		parameters: { cellSize: 5 },
		heightAt: () => 0
	});
	const parcelsByPlanCell = new Map(grid.cells.map(({ id }) => [id, ['site']]));
	const plan = { kind: 'carrier', grid, levels: storeys, parcelsByPlanCell } as const;
	const result = addressSpaceOp.run(plan, { lattice: 'box', sizing, storeys });
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

function grow(site: ReturnType<typeof hexSite>, steps: number) {
	const result = growAlongAxisOp.run({ site, occupancy: empty }, { steps, branchStoreys: 5 });
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

function readColumns(site: ReturnType<typeof hexSite>, occupancy: ReadonlyMap<CellRef, string>) {
	const columns = new Map<string, { owner: string; levels: number[] }[]>();
	for (const [id, owner] of occupancy) {
		const cell = required(site.space.cell(id), 'grown cell');
		const [plan] = cell.planCells;
		const spans = columns.get(plan) ?? [];
		const span = spans.find((entry) => entry.owner === owner);
		if (span) span.levels.push(cell.level);
		else spans.push({ owner, levels: [cell.level] });
		columns.set(plan, spans);
	}
	return columns;
}

test('a thirty-storey tower widens its core under the slenderness cap (FORM-2)', () => {
	const site = hexSite(30);
	const grown = grow(site, 30);
	const columns = readColumns(site, grown);
	const byOwner = Map.groupBy([...grown], ([, owner]) => owner);
	// The core module is the one that reaches the top storey.
	const [core] = [...byOwner].find(([, cells]) =>
		cells.some(([id]) => site.space.cell(id)?.level === 29)
	) ?? [''];
	const grounded = [...columns].filter(([, spans]) =>
		spans.some(({ owner, levels }) => owner === core && levels.includes(0))
	);
	expect(grounded.length).toBeGreaterThan(1);
	const area = grounded.reduce((total, [plan]) => {
		const column = required(
			site.columns.find(({ planCellId }) => planCellId === plan),
			'core column'
		);
		return total + Math.abs(measurePolygon(column.corners.map(({ position }) => position)).area);
	}, 0);
	expect((30 * sizing.levelHeightM) / Math.sqrt(area)).toBeLessThanOrEqual(
		towerForm.maxCoreSlenderness
	);
	// One connected core module (FORM-12), built the same way twice (PD-1).
	const coreCells = required(byOwner.get(core), 'core').map(([id]) => id);
	expect(readClusters(site.space, () => true, coreCells)).toHaveLength(1);
	expect([...grow(site, 30)]).toEqual([...grown]);
});

test('plates dock to the core every few storeys with free storeys below them (FORM-4)', () => {
	const site = hexSite(30);
	const grown = grow(site, 30);
	const levels = new Set<number>();
	for (const spans of readColumns(site, grown).values())
		for (const { levels: stack } of spans) {
			const sorted = stack.toSorted((a, b) => a - b);
			if (sorted[0] > 0) for (const level of sorted) levels.add(level);
		}
	const starts = [...levels].filter((level) => !levels.has(level - 1)).sort((a, b) => a - b);
	expect(starts.length).toBeGreaterThanOrEqual(3);
	for (const [i, start] of starts.entries())
		if (i) expect(start - starts[i - 1]).toBe(towerForm.dockIntervalStoreys);
});

test('an eight-storey building keeps a single-bay core and no plates', () => {
	const site = hexSite(8);
	const grown = grow(site, 8);
	const floating = [...readColumns(site, grown).values()].flatMap((spans) =>
		spans.filter(({ levels }) => Math.min(...levels) > 0)
	);
	expect(floating).toEqual([]);
	const top = [...readColumns(site, grown)].filter(([, spans]) =>
		spans.some(({ levels }) => levels.includes(7))
	);
	expect(top).toHaveLength(1);
});
