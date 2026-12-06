import { describe, expect, test } from 'bun:test';
import { readClusters } from '../../../lib/domain/address-space';
import { createConnectionFitter } from '../../../lib/domain/module-connection';
import { readArchitectureStudyGraph, readHouseSeed } from '../../../lib/world/architecture-studies';
import { createStudyDoc } from './study-graph';
import { generateStudyHouse } from './study-random-house';

type House = ReturnType<typeof generateStudyHouse>;

const examples = [
	['1', 'corner-quad', 'box', 2, false, 'frame', undefined],
	['4', 'triangle', 'bcc', 21, true, 'stack', 'collar'],
	['6', 'bands', 'tree', 8, false, 'frame', undefined],
	['15', 'polar', 'antiprism', 22, true, 'frame', 'collar'],
	['19', 'hex', 'tetrahedral', 9, false, 'frame', 'gangway'],
	['29', 'organic', 'octree', 4, true, 'frame', 'collar']
] as const;

function snapshot(house: House) {
	const {
		plan,
		site: { space, ...site },
		run: { graph, occupancy, ...run },
		...settings
	} = house;
	return {
		settings: { ...settings, planKind: plan.kind },
		site,
		addresses: space.cells,
		run: { ...run, occupancy: [...occupancy] },
		structure: { joints: graph.joints, members: graph.members, definitions: graph.definitions }
	};
}

function expectSupportedHouse(house: House) {
	const {
		site: { space },
		run: { occupancy, bodies, placed, foundations, gravity }
	} = house;
	expect(space.cells.length).toBeLessThanOrEqual(24_000);
	expect(occupancy.size).toBeGreaterThan(0);
	expect(foundations.length).toBeGreaterThan(0);
	expect(gravity.unsupported).toEqual([]);

	const fit = createConnectionFitter({
		site: house.site,
		occupancy,
		bodies
	});
	for (const spec of placed) expect(fit(spec).fits).toBe(true);
	const owners = Map.groupBy(occupancy, ([, owner]) => owner);
	for (const entries of owners.values()) {
		const ids = entries.map(([cell]) => cell);
		for (const id of ids) expect(space.cell(id)?.id).toBe(id);
		expect(readClusters(space, () => true, ids)).toHaveLength(1);
	}
}

describe('sandbox seeded houses', () => {
	test.each(examples)(
		'seed %s produces the accepted %s × %s house',
		(seed, grid, lattice, storeys, basement, system, connector) => {
			const house = generateStudyHouse(seed);
			expect(house).toMatchObject({ grid, lattice, storeys, basement, run: { system } });
			expect(house.run.placed.map(({ kind }) => kind)).toEqual(connector ? [connector] : []);
			expectSupportedHouse(house);
		},
		30_000 // Cold high-resolution lattices can take longer in the full suite (#308).
	);

	test('the same numeric seed replays the site, addresses and structure', () => {
		expect(snapshot(generateStudyHouse('15'))).toEqual(snapshot(generateStudyHouse('15')));
	}, 15_000);

	test('text seeds replay by name or by their normalized word', () => {
		const seed = 'Harbor court';
		const house = generateStudyHouse(seed);
		expect(snapshot(generateStudyHouse(String(readHouseSeed(seed))))).toEqual(snapshot(house));
		expect(readHouseSeed('-1')).toBe(readHouseSeed('4294967295'));
		expect(readHouseSeed('4294967296')).toBe(readHouseSeed('0'));
	});

	test('the graph replays generated inputs through growth, connection and bearing operations', () => {
		const house = generateStudyHouse('15');
		const { lattice, storeys, basement, suggestions, growth, run } = house;
		const doc = createStudyDoc(
			{ lattice, storeys, basement, suggestions, steps: growth.steps, system: run.system },
			growth
		);
		const result = readArchitectureStudyGraph(doc, {
			inputs: {
				plan: { value: house.plan, revision: 'plan' },
				occupancy: { value: house.base, revision: 'seed' },
				edits: { value: house.edits, revision: 'edits' },
				placed: { value: run.placed, revision: 'placed' }
			}
		});
		expect(result.ok).toBe(true);
		if (!result.ok) throw new Error(result.message);
		expect(result.value.outputs).toMatchObject({
			occupancy: run.occupancy,
			placed: run.placed,
			gravity: run.gravity,
			foundations: run.foundations
		});
	});

	// Cold high-resolution lattices can take longer in the full suite (#308).
	for (let seed = 21; seed <= 40; seed++) {
		test(`seed sweep ${seed} respects the site and bearing invariants`, () => {
			expectSupportedHouse(generateStudyHouse(String(seed)));
		}, 30_000);
	}
});
