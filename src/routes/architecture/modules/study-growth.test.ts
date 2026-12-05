import { expect, test } from 'bun:test';
import { encodeGraphDoc, readGraphDoc } from '../../../lib/core/dataflow';
import { required } from '../../../lib/core/invariant';
import { readClusters, type CellRef } from '../../../lib/domain/address-space';
import { latticeChoices, planGridChoices } from '../../../lib/world/architecture-site';
import {
	addressSpaceOp,
	growAlongAxisOp,
	readEditedOccupancy,
	type AddressSpaceParameters
} from '../../../lib/world/architecture-graph';
import { runGravity } from '../../../lib/domain/structure';
import { readUnsupportedModules } from '../../../lib/world/architecture-structure';
import { defaults } from '../../../config/module-study';
import { recordStudyEdits } from './study-edits';
import { createStudyDoc, readStudyParameters, setStudyParameter } from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, studySizing } from './study-site';

const empty = new Map<CellRef, string>();

function address(
	plan: ReturnType<typeof createStudyPlan>,
	lattice: AddressSpaceParameters['lattice'],
	storeys: number
) {
	const result = addressSpaceOp.run(plan, { lattice, sizing: studySizing, storeys });
	if (!result.ok) throw new Error(result.message);
	return result.value;
}

for (const [grid, lattice] of [
	['frontage-strip', 'box'],
	['corner-quad', 'hex-prism']
] as const) {
	for (const system of ['frame', 'stack']) {
		test(`one saved ${grid} × ${lattice} graph bears 2, 8 and 30 storeys with ${system}`, () => {
			const runner = createStudyRunner();
			const plan = { revision: grid, value: createStudyPlan(grid) };
			const saved = createStudyDoc({ lattice, storeys: 30, steps: 30, system, suggestions: true });
			const decoded = readGraphDoc(JSON.parse(encodeGraphDoc(saved)));
			if (!decoded.ok) throw new Error(decoded.message);
			for (const storeys of [2, 8, 30]) {
				const doc = setStudyParameter(decoded.value, 'storeys', storeys);
				const site = runner.readSite(doc, plan);
				if (!site.ok) throw new Error(site.message);
				const run = runner.readRun(doc, {
					plan,
					occupancy: { revision: 'empty', value: empty },
					edits: { revision: 'no-edits', value: new Map() },
					placed: { revision: 'none', value: [] }
				});
				if (!run.ok) throw new Error(run.message);
				const { graph, loads, layout, occupancy, gravity } = run.value;
				expect(
					Math.max(
						...[...occupancy.keys()].map(
							(id) => required(site.value.space.cell(id), 'grown cell').level
						)
					)
				).toBe(storeys - 1);
				expect(gravity.unsupported).toEqual([]);
				expect(readUnsupportedModules(layout, occupancy, gravity).size).toBe(0);
				expect(gravity.appliedKN).toBeGreaterThan(0);
				expect(gravity.reactedKN).toBeCloseTo(gravity.appliedKN, 7);
				// Stack supplies its own transfers in the saved pipeline.
				if (system === 'frame') expect(runGravity(graph, loads)).toEqual(gravity);
			}
		}, 30_000);
	}
}

test.each(latticeChoices)(
	'%s keeps 4-storey addresses at eight and thirty storeys',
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
		for (const height of [8, 30, 2]) {
			const site = address(plan, lattice, height);
			const changed = growAlongAxisOp.run(
				{ site, occupancy: seed },
				{ steps: 0, branchStoreys: 0 }
			);
			if (!changed.ok) throw new Error(changed.message);
			expect([...changed.value.keys()]).toEqual(
				[...seed.keys()].filter((id) => required(low.space.cell(id), 'seed cell').level < height)
			);
			if (height >= 4) expect(changed.value).toEqual(seed);
		}
	},
	120_000
);

test.each(planGridChoices.map(({ id }) => id))(
	'%s grows deterministically on all lattices',
	(grid) => {
		const plan = createStudyPlan(grid);
		for (const lattice of latticeChoices) {
			const site = address(plan, lattice, 2);
			const parameters = { steps: 2, branchStoreys: defaults.growthBranchStoreys };
			const input = { site, occupancy: empty };
			const first = growAlongAxisOp.run(input, parameters);
			const second = growAlongAxisOp.run(input, parameters);
			if (!first.ok || !second.ok) throw new Error(`${grid} × ${lattice}: growth failed`);
			expect([...first.value]).toEqual([...second.value]);
			expect(first.value.size).toBeGreaterThan(0);
			expect([...first.value.keys()].every((id) => site.space.cell(id))).toBe(true);
			expect(new Set([...first.value.keys()].map((id) => site.space.cell(id)?.level))).toEqual(
				new Set([0, 1])
			);
		}
	},
	120_000
);

test('manual address edits override growth and survive temporary clipping and graph round trips', () => {
	const plan = createStudyPlan('frontage-strip');
	const tall = address(plan, 'box', 8);
	const short = address(plan, 'box', 2);
	const params = { steps: 8, branchStoreys: defaults.growthBranchStoreys };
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
	const decoded = readGraphDoc(JSON.parse(encodeGraphDoc(doc)));
	if (!decoded.ok) throw new Error(decoded.message);
	expect(
		readStudyParameters(decoded.value, settings, { lattices: ['box'], systems: ['frame'] })
	).toEqual({ ...settings, storeys: 2, basement: false });
});

test('a nested plan grows from a named column and keeps a seed owner at the same cell', () => {
	const plan = createStudyPlan('square', undefined, 'corner-quad');
	const site = address(plan, 'box', 30);
	const [anchor] = site.columns;
	const seed = required(
		site.space.cells.find(
			({ planCells, level }) => planCells.includes(anchor.planCellId) && level === 0
		),
		'ground cell at the anchor'
	);
	const occupancy = new Map([[seed.id, 'm1']]);
	const parameters = { steps: 30, branchStoreys: 0, anchor: anchor.planCellId };
	const result = growAlongAxisOp.run({ site, occupancy }, parameters);
	if (!result.ok) throw new Error(result.message);
	expect(result.value.get(seed.id)).toBe('m1');
	expect(occupancy.size).toBe(1);
	const cells = [...result.value.keys()].map((id) => required(site.space.cell(id), 'grown cell'));
	expect(
		cells.filter(({ planCells }) => planCells.includes(anchor.planCellId)).map((c) => c.level)
	).toEqual(Array.from({ length: 30 }, (_, level) => level));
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
