import { expect, test } from 'bun:test';
import { bounds, PlaceableObject } from '../../core/object';
import { Random } from '../../core/random';
import {
	buildBranchGraph,
	buildBranchObject,
	readSubsurfaceLines,
	type Branch,
	type BranchSpec
} from './index';

const tree: BranchSpec = { id: 'ash', archetype: 'tree', size: 7, generations: 1 };
const shrub: BranchSpec = { ...tree, id: 'hazel', archetype: 'shrub', size: 1.4 };
const seed = 314;

function captureError(run: () => unknown): unknown {
	try {
		run();
	} catch (error) {
		return error;
	}
	throw new Error('Expected validation to throw');
}

test.each([tree, shrub])('$archetype axes join by ID and stay on one side of ground', (spec) => {
	const graph = buildBranchGraph(spec, Random.create({ seed }));
	const seen = new Map<string, Branch>();
	for (const branch of graph.branches) {
		const { id, parentId, points, radius, role } = branch;
		expect(Number.isFinite(radius) && radius > 0).toBe(true);
		const [base, midpoint, tip] = points;
		expect(points.every((point) => point.every(Number.isFinite))).toBe(true);
		const direction = role === 'root' ? -1 : 1;
		expect(direction * base[2] >= 0).toBe(true);
		expect(direction * (midpoint[2] - base[2])).toBeGreaterThan(0);
		expect(direction * (tip[2] - midpoint[2])).toBeGreaterThan(0);
		if (parentId === null) {
			expect(base).toEqual([0, 0, 0]);
			expect(id).toStartWith(`/${role}/`);
		} else {
			expect(id).toStartWith(`${parentId}/${role}/`);
			expect(seen.get(parentId)?.points[2]).toEqual(base);
		}
		expect(seen.has(id)).toBe(false);
		seen.set(id, branch);
	}
	const trunkCount = graph.branches.filter(({ role }) => role === 'trunk').length;
	expect(trunkCount).toBe(spec.archetype === 'tree' ? 1 : 4);
	expect(new Set(graph.branches.map(({ role }) => role))).toEqual(
		new Set(['trunk', 'canopy', 'root'])
	);
});

test('rule paths survive changes to the plant size, identity and seed', () => {
	const first = buildBranchGraph(tree, Random.create({ seed }));
	const scaled = buildBranchGraph({ ...tree, id: 'elm', size: 9 }, Random.create({ seed: 1 }));
	expect(scaled.branches.map(({ id }) => id)).toEqual(first.branches.map(({ id }) => id));
	expect(scaled.branches[0].points).not.toEqual(first.branches[0].points);
});

test('buildBranchGraph repeats from a saved continuation and draws twice per branch', () => {
	const rng = Random.create({ seed });
	rng.number();
	const saved = rng.state;
	const replay = Random.create();
	replay.state = saved;
	const expected = replay.copy();
	const graph = buildBranchGraph(tree, rng);
	expect(buildBranchGraph(tree, replay)).toStrictEqual(graph);
	for (let index = 0; index < graph.branches.length; index++) {
		expected.number();
		expected.number();
	}
	expect(rng.state).toEqual(expected.state);
	expect(buildBranchGraph(tree, rng)).not.toEqual(graph);
});

test.each([
	[{ ...tree, size: Number.NaN }, 'invalid-branch-size'],
	[{ ...tree, size: 0 }, 'invalid-branch-size'],
	[{ ...tree, id: '' }, 'invalid-branch-id'],
	[{ ...tree, generations: 1.5 }, 'invalid-branch-generations']
] as const)('rejects invalid plant inputs atomically (%j)', (spec, code) => {
	const rng = Random.create({ seed });
	const saved = rng.state;
	expect(captureError(() => buildBranchGraph(spec, rng))).toMatchObject({ code });
	expect(rng.state).toEqual(saved);
});

test.each([
	{ ...tree, size: 32, generations: 4 },
	{ ...shrub, size: 0.25, generations: 4 }
])('projects $archetype at the supported size limit', (spec) => {
	const graph = buildBranchGraph(spec, Random.create({ seed }));
	const object = buildBranchObject(graph);
	expect(PlaceableObject.isValidated(object)).toBe(true);
	expect(object.id).toBe(graph.id);
	expect(object.slots).toEqual(['trunk', 'canopy', 'root']);
	expect(object.parts.map(({ id, slot }) => [id, slot])).toEqual(
		graph.branches.map(({ id, role }) => [id, role])
	);
	expect(object.parts.every(({ shape }) => shape.kind === 'mesh' && shape.indices.length > 0)).toBe(
		true
	);
	const extent = bounds(object);
	expect(object.footprint).toEqual({
		width: extent.max[0] - extent.min[0],
		depth: extent.max[1] - extent.min[1]
	});
	expect(extent.min[2]).toBeGreaterThan(-50);
	const roots = graph.branches.filter(({ role }) => role === 'root');
	const lines = readSubsurfaceLines(graph);
	expect(lines).toEqual(
		roots.map(({ id, parentId, points }) => ({ branchId: id, parentId, points }))
	);
	expect(lines[0].points).not.toBe(roots[0].points);
	expect(lines[0].points[0]).not.toBe(roots[0].points[0]);
});
