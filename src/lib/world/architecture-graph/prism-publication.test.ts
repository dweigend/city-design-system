import { expect, test } from 'bun:test';
import { createOpRegistry } from '../../core/dataflow';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { modulePorts, type ModuleBody } from '../../domain/module-body';
import type { ConnectionSpec } from '../../domain/module-connection';
import {
	architecturePipelineRegistry,
	createArchitectureGraphEvaluator,
	createBodyPlacementDoc,
	readArchitectureGraph,
	type BodyExtensionNode,
	type BodyModelGeometry
} from './index';
import { physicalGraphExample, physicalNodes } from './physical-example';

const [host] = physicalNodes;
const guest = {
	...host,
	id: 'guest',
	params: { ...host.params, body: 'guest', originM: [-4, -4, 0], sizeM: [1, 1, 4] }
} as const satisfies BodyExtensionNode;
const stop = {
	...host,
	id: 'stop',
	params: { ...host.params, body: 'stop', originM: [-7, -7, 9], sizeM: [1, 1, 1] }
} as const satisfies BodyExtensionNode;

function fixture(placed: ConnectionSpec[] = [], surround = true) {
	const { doc, options } = physicalGraphExample();
	const id = 'sink';
	const extensions: BodyExtensionNode[] = [
		host,
		guest,
		{
			id,
			op: 'body-insert',
			params: {
				version: 'body-model/1',
				guest: guest.id,
				hosts: [{ body: host.id, face: 'top' }],
				mode: 'sink',
				depthM: 1,
				clearanceM: 0.05,
				prism: { guestFace: 'top' }
			}
		},
		...(surround ? [stop] : [])
	];
	const wired = createBodyPlacementDoc(doc, [], [], [], [], [], [], extensions);
	// This fixture runs through connect. Its independent bodies are only used to test port exposure.
	const retained = new Set(
		wired.nodes.map(({ id }) => id).filter((id) => !['bear', 'gravity'].includes(id))
	);
	return {
		doc: {
			...wired,
			nodes: wired.nodes.filter(({ id }) => retained.has(id)),
			edges: wired.edges.filter(({ from, to }) => retained.has(from.node) && retained.has(to.node)),
			outputs: { bodies: wired.outputs.bodies, geometry: wired.outputs.geometry }
		},
		options: {
			...options,
			inputs: { ...options.inputs, placed: { value: placed, revision: 'prism-ports' } }
		}
	};
}

function runFixture(...args: Parameters<typeof fixture>) {
	const { doc, options } = fixture(...args);
	return readArchitectureGraph(doc, options);
}

test('a third solid flush against the exposed cap removes its dockability', () => {
	const exposed = runFixture([], false);
	const blocked = runFixture();
	if (!exposed.ok || !blocked.ok) throw new RangeError('Expected clear sink placements');
	const readGuest = (value: typeof blocked.value) =>
		required(
			(value.outputs.bodies as readonly ModuleBody[]).find(({ id }) => id === guest.id),
			'guest'
		);
	expect(modulePorts.definePort(readGuest(exposed.value), 'base')).toBeDefined();
	const body = readGuest(blocked.value);
	expect(body.ports.some(({ socket }) => socket === 'base')).toBe(false);
	expect(modulePorts.definePort(body, 'base')).toBeUndefined();
	const geometry = blocked.value.outputs.geometry as BodyModelGeometry;
	expect(geometry.cutPorts).toContainEqual({
		source: { module: guest.id, socket: 'base' },
		sourceFace: { body: guest.id, face: 'base' },
		cut: 'sink',
		status: 'rejected'
	});
});

test('connect rejects a required guest socket backed by the pocket floor', () => {
	const result = runFixture(
		[
			{
				source: 'placed',
				id: 'required-guest-cap',
				kind: 'collar',
				ends: [
					{ module: guest.id, socket: 'top' },
					{ module: host.id, socket: encodeKey(['side', '0']) }
				]
			}
		],
		false
	);
	expect(result).toMatchObject({ ok: false, nodeId: 'connect', code: 'cut-port-rejected' });
});

test.each([
	['body-insert', '1', '2'],
	['placed-site', '6', '7']
] as const)('%s invalidates continuations saved under version %s', (id, previous, current) => {
	const registry = architecturePipelineRegistry;
	expect(registry.get(id)?.version).toBe(current);
	const old = createOpRegistry(
		registry.ids.map((key) => {
			const op = required(registry.get(key), key);
			return key === id ? { ...op, version: previous } : op;
		})
	);
	const { doc, options } = fixture();
	const budget = { stepLimit: doc.nodes.length, sliceSteps: 1 };
	const checkpoint = createArchitectureGraphEvaluator(old).advanceGraph(doc, budget, options);
	if (checkpoint.status !== 'paused') throw new RangeError('Expected an old continuation');
	const resumed = createArchitectureGraphEvaluator().advanceGraph(
		doc,
		budget,
		options,
		checkpoint.continuation
	);
	expect(resumed).toMatchObject({ status: 'error', code: 'invalid-continuation' });
});

test('a saved publication resumes with the same final guest port rejections', () => {
	const { doc, options } = fixture();
	const evaluator = createArchitectureGraphEvaluator();
	const checkpoint = evaluator.advanceGraph(
		doc,
		{ stepLimit: doc.nodes.length, sliceSteps: doc.nodes.length - 1 },
		options
	);
	if (checkpoint.status !== 'paused') throw new RangeError('Expected a checkpoint before connect');
	const resumed = createArchitectureGraphEvaluator().advanceGraph(
		doc,
		{ stepLimit: doc.nodes.length, sliceSteps: 1 },
		options,
		JSON.parse(JSON.stringify(checkpoint.continuation))
	);
	const cold = readArchitectureGraph(doc, options);
	if (resumed.status !== 'complete' || !cold.ok)
		throw new RangeError('Expected both runs to finish');
	expect(resumed.output.outputs).toEqual(cold.value.outputs);
});
