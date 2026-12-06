import { expect, test } from 'bun:test';
import { bodyPlacementDefaults, readPortRef } from '../../domain/module-body';
import { createMemberGraph, runGravity, type GravityResult } from '../../domain/structure';
import {
	createBodyPlacementDoc,
	readArchitectureGraph,
	type BearResult,
	type BodyModelGeometry
} from './index';
import { connectionExample, pipelineExample } from './example';

test('removing the authored column leaves the upper body unsupported', () => {
	const { doc, options } = pipelineExample();
	const { bodies } = connectionExample();
	const floor = bodies
		.find(({ id }) => id === 'm2')
		?.ports.find(({ role }) => role.facing === 'floor');
	const roof = bodies
		.find(({ id }) => id === 'm1')
		?.ports.find(({ role }) => role.facing === 'roof');
	if (!floor || !roof) throw new RangeError('Expected ports on the facing storeys');
	const withSupport = createBodyPlacementDoc(
		doc,
		[{ ...bodyPlacementDefaults, body: 'm2', frame: 'upper' }],
		[
			{
				frame: 'upper',
				parent: 'world',
				pivotM: floor.frame.origin,
				offsetM: [0, 0, 0.75],
				yawRad: 0.18
			}
		],
		[],
		[],
		[{ seat: readPortRef(floor), bearing: readPortRef(roof) }]
	);
	const result = readArchitectureGraph(withSupport, options);
	if (!result.ok) throw new RangeError(result.message);
	const geometry = result.value.outputs.geometry as BodyModelGeometry;
	const gravity = result.value.outputs.gravity as GravityResult;
	expect(geometry.links).toHaveLength(1);
	const [link] = geometry.links;
	expect(link.role).toBe('support');
	expect(link.ends).toEqual([readPortRef(floor), readPortRef(roof)]);
	expect(link.contactsM[1][2]).toBe(roof.frame.origin[2]);
	expect(gravity).toMatchObject({ status: 'routed', unsupported: [], unreactedKN: 0 });
	expect(gravity.members.find(({ id }) => id === link.id)?.verticalKN).toBeGreaterThan(0);

	const { graph, loads, transfers } = result.value.nodes.bear as BearResult;
	const upperLoad = loads.find(({ joint }) => joint === 'body/m2');
	if (!upperLoad) throw new RangeError('Expected a load on the upper body');
	expect(upperLoad.forceKN).toBeGreaterThan(0);
	const withoutSupport = createMemberGraph({
		...graph,
		members: graph.members.filter(({ id }) => id !== link.id)
	});
	const unsupported = runGravity(withoutSupport, loads, transfers);
	expect(unsupported.status).toBe('unrouted');
	expect(unsupported.unsupported).toContain(upperLoad.joint);
	expect(unsupported.unreactedKN).toBeCloseTo(upperLoad.forceKN);
});
