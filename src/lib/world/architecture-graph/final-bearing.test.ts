import { expect, test } from 'bun:test';
import { encodeKey } from '../../core/ref';
import { required } from '../../core/invariant';
import { bounds, type Vec3 } from '../../core/geometry';
import { bodyPlacementDefaults } from '../../domain/module-body';
import {
	createBodyPlacementDoc,
	readArchitectureGraph,
	type BodyExtensionNode,
	type BodyModelGeometry
} from './index';
import { connectionExample, pipelineExample } from './example';
import { physicalPlan } from './physical-example';

function fixture(mode: 'strut' | 'cantilever', fill: Vec3) {
	const { doc, options } = pipelineExample();
	const site = connectionExample();
	const receiver = site.bodies[0];
	const axis = mode === 'strut' ? 2 : 0;
	const receiverPort = required(
		receiver.ports.find(({ frame }) => frame.normal[axis] === 1),
		'receiver port'
	);
	const [x, y, z] = receiverPort.frame.origin;
	const { min, max } = required(
		bounds(receiver.patches.flatMap(({ inset }) => inset)),
		'receiver bounds'
	);
	const depth = max[1] - min[1];
	const seat = { module: 'guest', socket: mode === 'strut' ? 'base' : encodeKey(['side', '3']) };
	const bearing = { module: receiver.id, socket: receiverPort.socket };
	const version = 'body-model/1';
	const chain: BodyExtensionNode[] = [
		{
			id: 'guest',
			op: 'body-free',
			params: {
				version,
				body: seat.module,
				frame: 'world',
				originM:
					mode === 'strut' ? [x - 0.5, y - 0.5, z + 1] : [x + 0.5, y - 0.758 * depth, z - 0.5],
				sizeM: [1, mode === 'strut' ? 1 : 1.816 * depth, 1],
				...(mode === 'cantilever' && {
					profile: [
						[0, 0],
						[1, 0],
						[1, 1],
						[0, 0.9]
					]
				}),
				bearing: 'attached'
			}
		},
		mode === 'strut'
			? { id: mode, op: 'body-support', params: { version, seat, bearing } }
			: {
					id: mode,
					op: 'body-cantilever',
					params: { version, seat, bearing, axis: [1, 0], maxRatio: 0.6 }
				}
	];
	const shrink: BodyExtensionNode = {
		id: 'shrink',
		op: 'body-placement',
		params: { ...bodyPlacementDefaults, version, body: receiver.id, fill, seating: 'centered' }
	};
	const occupancy = new Map([...site.occupancy].filter(([, owner]) => owner === receiver.id));
	const run = (extensions: readonly BodyExtensionNode[]) => {
		const wired = createBodyPlacementDoc(doc, [], [], [], [], [], [], extensions);
		const downstream = new Set(['connect', 'bear', 'gravity']);
		return readArchitectureGraph(
			{
				...wired,
				nodes: wired.nodes.filter(({ id }) => !downstream.has(id)),
				edges: wired.edges.filter(({ to }) => !downstream.has(to.node)),
				inputs: wired.inputs?.filter(({ to }) => !downstream.has(to.node)),
				outputs: { geometry: wired.outputs.geometry }
			},
			{
				inputs: {
					plan: { ...options.inputs.plan, value: physicalPlan },
					occupancy: { value: occupancy, revision: 'one-receiver' }
				}
			}
		);
	};
	return { before: run(chain), after: run([...chain, shrink]) };
}

test('shrinking an occupied receiver below an authored strut foot rejects publication', () => {
	const { before, after } = fixture('strut', [1, 1, 0.5]);
	expect(before.ok).toBe(true);
	expect(after).toMatchObject({
		ok: false,
		nodeId: 'placed-site',
		message: expect.stringContaining('published bearing contact')
	});
});

test('shrinking a coplanar receiver raises the cantilever ratio from 0.558 to 1.616', () => {
	const { before, after } = fixture('cantilever', [1, 0.5, 1]);
	if (!before.ok) throw new RangeError(before.message);
	const geometry = before.value.outputs.geometry as BodyModelGeometry;
	expect(geometry.physicalBearings?.[0].ratio).toBeCloseTo(0.558);
	if (after.ok) throw new RangeError('Expected the final cantilever ratio to be rejected');
	expect(after.nodeId).toBe('placed-site');
	expect(after.message).toContain('exceeds authored limit 0.6');
	const ratio = Number(after.message.match(/bearing ratio (\S+)/)?.[1]);
	expect(ratio).toBeCloseTo(1.616);
});
