import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import {
	buildSoilColumn,
	createTerrainSampler,
	readClearSegment,
	type TerrainMode
} from '../../domain/subsurface';
import { buildRootDown, buildWorldColonization, buildWorldVegetation } from './index';

const seed = 12;
const planting = { id: 'elm', archetype: 'tree', size: 5.2, position: [1.15, 0.3] } as const;
const blockers = [
	{ id: 'basement', bounds: { min: [1.65, -1.2, -2.25], max: [3.8, 1.65, -0.15] } },
	{ id: 'pile', bounds: { min: [-1.4, -0.35, -5], max: [-0.75, 0.3, -0.25] } },
	{ id: 'pipe', bounds: { min: [-2.4, -1.15, -1.1], max: [4.1, -0.9, -0.65] } }
] as const;

test.each(['flat', 'slope', 'terrace'] as const)(
	'roots remain attached and clear of all works on %s terrain',
	(mode: TerrainMode) => {
		const terrain = { mode, origin: [0, 0], datumZ: 0, grade: [0.15, 0.05] } as const;
		const random = Random.create({ seed });
		const first = buildWorldVegetation(planting, terrain, blockers, random);
		const unblocked = buildWorldVegetation(planting, terrain, [], random);
		expect(first).toEqual(
			buildWorldVegetation(planting, terrain, blockers, Random.create({ seed }))
		);
		expect(first.roots.length).toBeGreaterThan(0);
		expect(first.roots).not.toEqual(unblocked.roots);
		expect(first.origin[2]).toBe(
			createTerrainSampler(terrain).sampleTerrainHeight(...planting.position)
		);
		const records = new Map(first.graph.branches.map((branch) => [branch.id, branch]));
		for (const root of first.graph.branches.filter(({ role }) => role === 'root')) {
			const [a, mid, b] = root.points;
			expect(readClearSegment(a, mid, blockers, root.radius + first.clearance)).toBe(true);
			expect(readClearSegment(mid, b, blockers, root.radius + first.clearance)).toBe(true);
			if (root.parentId) {
				const parent = records.get(root.parentId);
				if (!parent) throw new Error('Expected the root parent to survive');
				expect(a).toEqual(parent.points[2]);
			}
		}
	}
);

test('an elevated seat and its feeder resolve a load-following core into competent rock', () => {
	const soil = buildSoilColumn('yard', 0, Random.create({ seed }));
	const root = buildRootDown(
		{
			address: 'canopy-core',
			position: [0, 0, 4],
			loadKn: 75,
			feeders: [{ address: 'pod', position: [0.8, 1, 5], loadKn: 35 }]
		},
		soil,
		[]
	);
	expect(root.gravity.reactedKN).toBeCloseTo(110);
	expect(root.gravity.unsupported).toEqual([]);
	expect(root.foundation.kind).toBe('root-core');
	expect(root.toe.position[2]).toBeLessThan(soil.strata[4].topZ);
	const [buttress, stem, feeder] = root.parts.map(({ id }) => root.radii[id]);
	expect(buttress).toBeGreaterThan(stem);
	expect(stem).toBeGreaterThanOrEqual(feeder);
});

test('roof and facade patches share a seeded budget and avoid face openings', () => {
	const roof = {
		id: 'roof',
		body: 'house',
		kind: 'roof',
		outer: [
			[0, 0, 3],
			[4, 0, 3],
			[4, 4, 3],
			[0, 4, 3]
		],
		anchorSeeds: [[0.35, 0.3, 3]],
		light: 1,
		moisture: 1,
		exposure: 0
	} as const;
	const facade = {
		...roof,
		id: 'wall',
		kind: 'facade',
		outer: [
			[0, 0, 0],
			[4, 0, 0],
			[4, 0, 3],
			[0, 0, 3]
		],
		holes: [
			[
				[1, 0, 1],
				[3, 0, 1],
				[3, 0, 2],
				[1, 0, 2]
			]
		],
		anchorSeeds: [[0.4, 0, 0.4]]
	} as const;
	const result = buildWorldColonization([roof, facade], 4000, Random.create({ seed }));
	expect(result).toEqual(buildWorldColonization([roof, facade], 4000, Random.create({ seed })));
	expect(result.stepsUsed).toBeLessThanOrEqual(4000);
	expect(result.patches.every(({ particles }) => particles.length > 1)).toBe(true);
	for (const {
		position: [x, y, z]
	} of result.patches[1].particles) {
		expect(y).toBe(0);
		expect(x > 1 && x < 3 && z > 1 && z < 2).toBe(false);
	}
});
