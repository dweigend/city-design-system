import { describe, expect, test } from 'bun:test';
import { readClusters } from '../../../lib/domain/address-space';
import { createConnectionFitter } from '../../../lib/domain/module-connection';
import { readHouseSeed, readArchitectureStudyGraph } from '../../../lib/world/architecture-studies';
import { createStudyDoc } from './study-graph';
import { generateStudyHouse } from './study-random-house';

type House = ReturnType<typeof generateStudyHouse>;

const examples = [
	{
		seed: '1',
		grid: 'corner-quad',
		lattice: 'box',
		storeys: 2,
		basement: false,
		system: 'frame',
		connector: undefined
	},
	{
		seed: '4',
		grid: 'triangle',
		lattice: 'bcc',
		storeys: 21,
		basement: true,
		system: 'stack',
		connector: 'collar'
	},
	{
		seed: '6',
		grid: 'bands',
		lattice: 'tree',
		storeys: 8,
		basement: false,
		system: 'frame',
		connector: undefined
	},
	{
		seed: '15',
		grid: 'polar',
		lattice: 'antiprism',
		storeys: 22,
		basement: true,
		system: 'frame',
		connector: 'collar'
	},
	{
		seed: '19',
		grid: 'hex',
		lattice: 'tetrahedral',
		storeys: 9,
		basement: false,
		system: 'frame',
		connector: 'gangway'
	},
	{
		seed: '29',
		grid: 'organic',
		lattice: 'octree',
		storeys: 4,
		basement: true,
		system: 'frame',
		connector: 'collar'
	}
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
	for (const { seed, grid, lattice, storeys, basement, system, connector } of examples) {
		test(`seed ${seed} produces the accepted ${grid} × ${lattice} house`, () => {
			const house = generateStudyHouse(seed);
			expect(house).toMatchObject({ grid, lattice, storeys, basement, run: { system } });
			expect(house.run.placed.map(({ kind }) => kind)).toEqual(connector ? [connector] : []);
			expectSupportedHouse(house);
			expect(snapshot(generateStudyHouse(seed))).toEqual(snapshot(house));
		}, 15_000);
	}

	test('accepted seeds span each height range and both foundation and bearing choices', () => {
		expect(new Set(examples.map(({ grid }) => grid)).size).toBe(examples.length);
		expect(new Set(examples.map(({ lattice }) => lattice)).size).toBe(examples.length);
		const heights = examples.map(({ storeys }) => Number(storeys));
		expect(heights.some((height) => height >= 2 && height <= 4)).toBe(true);
		expect(heights.some((height) => height >= 6 && height <= 10)).toBe(true);
		expect(heights.some((height) => height >= 14 && height <= 28)).toBe(true);
		expect(new Set(examples.map(({ basement }) => basement))).toEqual(new Set([true, false]));
		expect(new Set(examples.map(({ system }) => system))).toEqual(new Set(['frame', 'stack']));
	});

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

	// Cold high-resolution lattices can take longer in the full suite (#305).
	for (let seed = 21; seed <= 40; seed++) {
		test(`seed sweep ${seed} respects the site and bearing invariants`, () => {
			expectSupportedHouse(generateStudyHouse(String(seed)));
		}, 30_000);
	}
});
