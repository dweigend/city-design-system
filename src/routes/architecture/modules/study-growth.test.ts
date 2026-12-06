import { graphDefaults } from '$lib/world/architecture-graph';
import { expect, test } from 'bun:test';
import { required } from '../../../lib/core/invariant';
import { readClusters, type CellRef } from '../../../lib/domain/address-space';
import { runGravity } from '../../../lib/domain/structure';
import {
	addressSpaceOp,
	growAlongAxisOp,
	readEditedOccupancy,
	type AddressSpaceParameters
} from '../../../lib/world/architecture-graph';
import { readUnsupportedModules } from '../../../lib/world/architecture-structure';
import { recordStudyEdits } from './study-edits';
import { createStudyDoc, readStudyParameters, setStudyParameter } from './study-graph';
import { createStudyRunner } from '../../../lib/world/architecture-studies';
import { createStudyPlan, studySizing } from './study-site';
import { roundTrip, studyBindings } from './study-test-fixture';

const empty = new Map<CellRef, string>();
type AddressedSite = ReturnType<typeof address>;

function levels(site: AddressedSite, ids: Iterable<CellRef>) {
	return [...ids].map((id) => required(site.space.cell(id), 'grown cell').level);
}

function address(
	plan: ReturnType<typeof createStudyPlan>,
	lattice: AddressSpaceParameters['lattice'],
	storeys: number
) {
	const result = addressSpaceOp.run(plan, { lattice, sizing: studySizing, storeys });
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

test.each([
	['frontage-strip', 'box', 'frame'],
	['corner-quad', 'hex-prism', 'stack']
] as const)(
	'one saved %s × %s graph bears 2 and 30 storeys with %s',
	(grid, lattice, system) => {
		const runner = createStudyRunner();
		const plan = { revision: grid, value: createStudyPlan(grid) };
		const saved = roundTrip(
			createStudyDoc({ lattice, storeys: 30, steps: 30, system, suggestions: true })
		);
		const bindings = studyBindings(runner, { occupancy: empty, placed: [], counter: 1 }, plan);
		for (const storeys of [2, 30]) {
			const doc = setStudyParameter(saved, 'storeys', storeys);
			const site = runner.readSite(doc, plan);
			if (!site.ok) throw new Error(site.message);
			const run = runner.readRun(doc, bindings);
			if (!run.ok) throw new Error(run.message);
			const { graph, loads, layout, occupancy, gravity } = run.value;
			expect(Math.max(...levels(site.value, occupancy.keys()))).toBe(storeys - 1);
			expect(gravity.unsupported).toEqual([]);
			expect(readUnsupportedModules(layout, occupancy, gravity).size).toBe(0);
			expect(gravity.appliedKN).toBeGreaterThan(0);
			expect(gravity.reactedKN).toBeCloseTo(gravity.appliedKN, 7);
			if (system === 'frame') expect(runGravity(graph, loads)).toEqual(gravity);
		}
	},
	30_000
);

test.each(['box', 'tree', 'octet'] as const)(
	'%s preserves four-storey addresses as height changes',
	(lattice) => {
		const plan = createStudyPlan('frontage-strip');
		const low = address(plan, lattice, 4);
		// The tree lattice has point bearings. A supported group can still hold separate bodies.
		const owners = new Map(
			readClusters(low.space, () => true).flatMap((cells, index) =>
				cells.map((cell) => [cell, `existing/${index}`] as const)
			)
		);
		const seed = new Map(low.space.cells.map(({ id }) => [id, required(owners.get(id), id)]));
		for (const height of [30, 2]) {
			const site = address(plan, lattice, height);
			const changed = growAlongAxisOp.run(
				{ site, occupancy: seed },
				{ steps: 0, branchStoreys: 0 }
			);
			if (!changed.ok) throw new Error(changed.message);
			const retained = [...seed.keys()].filter(
				(id) => required(low.space.cell(id), 'seed cell').level < height
			);
			expect([...changed.value.keys()]).toEqual(retained);
			if (height >= 4) expect(changed.value).toEqual(seed);
		}
	},
	30_000
);

test.each([
	['frontage-strip', 'box'],
	['square', 'octree'],
	['polar', 'tree']
] as const)('%s × %s grows deterministically on stable addresses', (grid, lattice) => {
	const site = address(createStudyPlan(grid), lattice, 2);
	const params = { steps: 2, branchStoreys: graphDefaults.growthBranchStoreys };
	const input = { site, occupancy: empty };
	const first = growAlongAxisOp.run(input, params);
	const second = growAlongAxisOp.run(input, params);
	if (!first.ok || !second.ok) throw new Error('Expected growth');
	expect([...first.value]).toEqual([...second.value]);
	expect(new Set(levels(site, first.value.keys()))).toEqual(new Set([0, 1]));
});

test('manual address edits override growth and survive temporary clipping and graph round trips', () => {
	const plan = createStudyPlan('frontage-strip');
	const tall = address(plan, 'box', 8);
	const short = address(plan, 'box', 2);
	const params = { steps: 8, branchStoreys: graphDefaults.growthBranchStoreys };
	const initial = growAlongAxisOp.run({ site: tall, occupancy: empty }, params);
	if (!initial.ok) throw new Error(initial.message);
	const removed = required(
		[...initial.value.keys()].find((id) => tall.space.cell(id)?.level === 7),
		'tower top'
	);
	const added = required(
		tall.space.cells.find(({ id, level }) => level === 7 && !initial.value.has(id)),
		'empty bay'
	);
	const edited = new Map(initial.value).set(added.id, 'm42');
	edited.delete(removed);
	const edits = recordStudyEdits(new Map(), initial.value, edited);
	expect(readEditedOccupancy(short.space, edited, edits).size).toBeLessThan(edited.size);
	const restored = growAlongAxisOp.run({ site: tall, occupancy: empty, edits }, params);
	expect(restored).toEqual({ ok: true, value: edited });

	const settings = {
		lattice: 'box',
		storeys: 8,
		steps: 8,
		system: 'frame',
		suggestions: false
	} as const;
	const doc = setStudyParameter(createStudyDoc(settings), 'storeys', 2);
	const decoded = roundTrip(doc);
	expect(readStudyParameters(decoded, settings, { lattices: ['box'], systems: ['frame'] })).toEqual(
		{ ...settings, storeys: 2, basement: false }
	);
});

test('a nested plan grows from a named column and keeps a seed owner at the same cell', () => {
	const plan = createStudyPlan('square', undefined, 'corner-quad');
	const site = address(plan, 'box', 30);
	const anchor = site.columns[0].planCellId;
	const core = site.space.cells.filter(({ planCells }) => planCells.includes(anchor));
	const seed = required(
		core.find(({ level }) => level === 0),
		'ground cell at the anchor'
	);
	const occupancy = new Map([[seed.id, 'm1']]);
	const parameters = { steps: 30, branchStoreys: 0, anchor };
	const result = growAlongAxisOp.run({ site, occupancy }, parameters);
	if (!result.ok) throw new Error(result.message);
	expect(result.value.get(seed.id)).toBe('m1');
	expect(occupancy.size).toBe(1);
	const grown = core.filter(({ id }) => result.value.has(id)).map(({ level }) => level);
	expect(grown).toEqual(Array.from({ length: 30 }, (_, level) => level));
});

test('a replaced core cell splits the remaining generated body at its original addresses (FORM-12)', () => {
	const site = address(createStudyPlan('frontage-strip'), 'box', 4);
	const anchor = site.columns[0].planCellId;
	const core = site.space.cells.filter(({ planCells }) => planCells.includes(anchor));
	const parameters = { steps: 4, branchStoreys: 0, anchor };
	const occupancy = new Map([[core[1].id, 'existing']]);
	const first = growAlongAxisOp.run({ site, occupancy }, parameters);
	if (!first.ok) throw new Error(first.message);
	expect(first.value.get(core[1].id)).toBe('existing');
	expect(first.value.get(core[0].id)).not.toBe(first.value.get(core[2].id));
	expect(first.value.get(core[2].id)).toBe(first.value.get(core[3].id));
	expect([...first.value.keys()].sort()).toEqual(core.map(({ id }) => id).sort());
	for (const cells of Map.groupBy([...first.value], ([, owner]) => owner).values()) {
		expect(
			readClusters(
				site.space,
				() => true,
				cells.map(([cell]) => cell)
			)
		).toHaveLength(1);
	}
	expect(growAlongAxisOp.run({ site, occupancy }, parameters)).toEqual(first);
	const removed = growAlongAxisOp.run(
		{ site, occupancy: empty, edits: new Map([[core[1].id, null]]) },
		parameters
	);
	if (!removed.ok) throw new Error(removed.message);
	expect(removed.value.get(core[1].id)).toBeUndefined();
	expect(removed.value.get(core[0].id)).not.toBe(removed.value.get(core[2].id));
});
