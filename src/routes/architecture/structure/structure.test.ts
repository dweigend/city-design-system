import { expect, test } from 'bun:test';
import { sum, type Vec3 } from '../../../lib/core/geometry';
import { createFrameBayObject } from '../../../lib/domain/structure';
import { projectStructure } from '../../../lib/scene/structure-projection';
import { structureConsumerExample } from './example';

test('the Bible and the lattice-bay frame asset agree on member IDs, geometry and gravity loads', () => {
	const { graph, bible, sandbox } = structureConsumerExample();
	expect(sandbox.memberIds).toHaveLength(12);
	expect(sandbox.memberIds).toEqual(graph.members.map(({ id }) => id));
	expect(sandbox.asset).toEqual(createFrameBayObject(sandbox.asset.id, graph));
	expect(sandbox.loads).toEqual(bible.loads);
	expect(sandbox.result).toEqual(bible.result);
	expect(bible.result.balanced).toBe(true);
	expect(bible.result.appliedKN).toBeCloseTo(14);
	expect(bible.result.reactedKN).toBeCloseTo(14);
	expect(bible.loads).toHaveLength(4);
	const topJoints = graph.joints.filter(({ position }) => position[2] === 7);
	expect(bible.loads.map(({ joint }) => joint).sort()).toEqual(topJoints.map(({ id }) => id));
	for (const { forceKN } of bible.loads) expect(forceKN).toBeCloseTo(3.5);
	const loadedMembers = bible.result.members.filter(({ verticalKN }) => verticalKN > 0);
	expect(loadedMembers.map(({ id }) => id)).toEqual(
		graph.members.filter(({ role }) => role === 'column').map(({ id }) => id)
	);
	for (const { axialKN, verticalKN } of loadedMembers) {
		expect(axialKN ?? NaN).toBeCloseTo(3.5);
		expect(verticalKN).toBeCloseTo(3.5);
	}
});

test('translation moves every explicit member endpoint and preserves addresses and forces', () => {
	const offset: Vec3 = [20, -15, 11];
	const base = structureConsumerExample();
	const moved = structureConsumerExample(offset);
	expect(moved.graph.members).toEqual(base.graph.members);
	expect(moved.graph.joints).toEqual(
		base.graph.joints.map((joint) => ({ ...joint, position: sum(joint.position, offset) }))
	);
	expect(moved.bible).toEqual(base.bible);
	expect(moved.sandbox.memberIds).toEqual(base.sandbox.memberIds);
	expect(moved.sandbox.loads).toEqual(base.sandbox.loads);
	expect(moved.sandbox.result).toEqual(base.sandbox.result);

	const before = projectStructure(base.graph, { supports: false });
	const after = projectStructure(moved.graph, { supports: false });
	expect(before.flatMap(({ strokeSegments }) => strokeSegments ?? [])).toHaveLength(12 * 6);
	expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
	expect(after.map(({ strokeSegments }) => strokeSegments)).toEqual(
		before.map(({ strokeSegments }) => strokeSegments?.map((value, i) => value + offset[i % 3]))
	);
});
