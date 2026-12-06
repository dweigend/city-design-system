import { expect, test } from 'bun:test';
import { Random } from '../../core/random';
import { buildBranchGraph, readBranchRadii } from './index';

test.each(['ground-cover', 'climber'] as const)(
	'%s extends the existing addressed crown-and-root grammar',
	(archetype) => {
		const graph = buildBranchGraph(
			{ id: archetype, archetype, size: 2, generations: 1 },
			Random.create({ seed: 8 })
		);
		expect(graph.archetype).toBe(archetype);
		expect(graph.branches.some(({ role }) => role === 'trunk')).toBe(true);
		expect(graph.branches.some(({ role }) => role === 'root')).toBe(true);
	}
);

test('pipe areas accumulate child areas and local load independent of parent declaration order', () => {
	const specs = [
		{ id: 'a', parentId: 'parent', radius: 2 },
		{ id: 'parent', parentId: null, radius: 1 },
		{ id: 'b', parentId: 'parent', radius: 3 },
		{ id: 'foot', parentId: null, radius: 1 }
	];
	const radii = readBranchRadii(specs, new Map([['parent', Math.PI * 3]]));
	expect(radii.get('a')).toBe(2);
	expect(radii.get('parent')).toBeCloseTo(4);
	expect(radii.get('foot')).toBe(1);
});
