import { expect, test } from 'bun:test';
import { bodyPlacementDefaults, readPortRef } from '../../domain/module-body';
import type { GravityResult } from '../../domain/structure';
import { createBodyPlacementDoc, readArchitectureGraph, type BodyModelGeometry } from './index';
import { connectionExample, pipelineExample } from './example';

test('authored column carries the upper body to a named lower deck in a different frame', () => {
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
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.members.find(({ id }) => id === link.id)?.verticalKN).toBeGreaterThan(0);
});
