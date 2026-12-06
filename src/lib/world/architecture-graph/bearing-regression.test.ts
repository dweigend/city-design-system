import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { dotProduct, displacement, readLoopAreaVector, interpolation } from '../../core/geometry';
import {
	createBodyPlacementDoc,
	readArchitectureGraph,
	type BodyExtensionNode,
	type BodyModelGeometry
} from './index';
import { physicalGraphExample, physicalNodes } from './physical-example';
const version = 'body-model/1';
const [core] = physicalNodes;
const raised = {
	id: 'raised',
	op: 'body-free',
	params: {
		version,
		body: 'raised',
		frame: 'world',
		originM: [-7.5, -7.5, 7],
		sizeM: [2, 2, 1],
		bearing: 'attached'
	}
} as const satisfies BodyExtensionNode;
const strut = {
	id: 'strut',
	op: 'body-support',
	params: {
		version,
		seat: { module: 'raised', socket: 'base' },
		bearing: { module: 'core', socket: 'top' }
	}
} as const satisfies BodyExtensionNode;

const shaft = {
	id: 'shaft',
	op: 'body-hollow',
	params: {
		version,
		body: 'core',
		kind: 'shaft',
		cut: {
			mode: 'pierce',
			face: 'top',
			exit: 'base',
			rimM: [
				[-7, -7, 6],
				[-6, -7, 6],
				[-6, -6, 6],
				[-7, -6, 6]
			]
		}
	}
} as const satisfies BodyExtensionNode;

test('a compression strut cannot land on the open center of a through-shaft', () => {
	const opening = encodeKey([encodeKey([shaft.id, 'core', 'top']), 'entry']);
	const seat = {
		...strut,
		params: { ...strut.params, bearing: { module: 'core', socket: opening } }
	};
	const { evaluation } = physicalGraphExample([core, shaft, raised, seat]);
	expect(evaluation).toMatchObject({
		ok: false,
		nodeId: 'strut',
		message: expect.stringContaining('surviving solid material')
	});
});

test('a later cut cannot remove the backing of an existing compression strut', () => {
	const { evaluation } = physicalGraphExample([core, raised, strut, shaft]);
	expect(evaluation).toMatchObject({ ok: false, nodeId: 'placed-site' });
});

test.each([
	[1, 0],
	[0.1, 1]
] as const)('a 4 m arm on a 3 m core exceeds 0.5 even with requested axis (%s, %s)', (x, y) => {
	const chain = physicalNodes.map((node) =>
		node.id === 'project'
			? { ...node, params: { ...node.params, axis: [x, y] as const, maxRatio: 0.5 } }
			: node
	);
	expect(physicalGraphExample(chain).evaluation).toMatchObject({
		ok: false,
		nodeId: 'project',
		message: expect.stringContaining('bearing ratio')
	});
});

test('reapplying the same placement chain preserves external connections and compiles', () => {
	const extensions = [core, raised, strut];
	const { doc, options } = physicalGraphExample(extensions);
	const outside = { id: 'alternate-publication', op: 'placed-site' };
	const links = [
		{
			id: 'alternate-state',
			from: { node: strut.id, port: 'state' },
			to: { node: outside.id, port: 'state' }
		},
		{
			id: 'alternate-site',
			from: { node: 'placed-site', port: 'structureSite' },
			to: { node: outside.id, port: 'site' }
		}
	];
	const original = { ...doc, nodes: [...doc.nodes, outside], edges: [...doc.edges, ...links] };
	const replaced = createBodyPlacementDoc(original, [], [], [], [], [], [], extensions);
	expect(replaced.edges).toEqual(expect.arrayContaining(links));
	expect(new Set(replaced.edges.map(({ id }) => id)).size).toBe(replaced.edges.length);
	expect(readArchitectureGraph(replaced, options).ok).toBe(true);
});

test('unordered support and suspension writers conflict on the seat body', () => {
	const suspend = {
		id: 'suspend',
		op: 'body-suspend',
		params: {
			version,
			seat: { module: 'raised', socket: 'top' },
			bearing: { module: 'core', socket: 'base' }
		}
	} as const satisfies BodyExtensionNode;
	const { doc, options } = physicalGraphExample([core, raised, strut, suspend]);
	const parallel = {
		...doc,
		edges: doc.edges.map((edge) =>
			edge.to.node === suspend.id ? { ...edge, from: { node: raised.id, port: 'state' } } : edge
		)
	};
	expect(readArchitectureGraph(parallel, options)).toMatchObject({
		ok: false,
		nodeId: suspend.id,
		message: 'Unordered body writers strut and suspend for raised'
	});
});

test.each(['compression', 'tie'] as const)(
	'a %s member publishes two outward caps and four outward quads',
	(mode) => {
		const fixture =
			mode === 'compression' ? physicalGraphExample([core, raised, strut]) : physicalGraphExample();
		if (!fixture.evaluation.ok) throw new RangeError(fixture.evaluation.message);
		const geometry = fixture.evaluation.value.outputs.geometry as BodyModelGeometry;
		const bearing = required(
			geometry.physicalBearings?.find((item) => item.mode === mode),
			'bearing'
		);
		const faces = geometry.faces.filter(({ id }) => id.body === bearing.id);
		expect(faces.map(({ id }) => id.face)).toEqual([
			'bottom',
			'top',
			'side/0',
			'side/1',
			'side/2',
			'side/3'
		]);
		const material = required(bearing.material, 'bearing stock');
		expect(faces.map(({ outerM }) => outerM)).toEqual([...material.facesM]);
		const center = interpolation(...bearing.contacts, 0.5);
		for (const { outerM } of faces) {
			expect(outerM).toHaveLength(4);
			const normal = readLoopAreaVector(outerM);
			expect(dotProduct(normal, displacement(center, outerM[0]))).toBeGreaterThan(0);
			expect(dotProduct(normal, displacement(outerM[0], outerM[3]))).toBeCloseTo(0);
		}
		const heights = bearing.contacts.map((point) => point[2]).sort((a, b) => a - b);
		for (const [i, z] of heights.entries())
			expect(faces[i].outerM.every((point) => point[2] === z)).toBe(true);
	}
);

test('reapplying extensions preserves the incoming edge from a second body-state node', () => {
	const extensions = [core, raised, strut];
	const { doc, options } = physicalGraphExample(extensions);
	const root = { id: 'alternate-state', op: 'body-state' };
	const incoming = required(
		doc.edges.find(({ to }) => to.node === core.id),
		'initial binding'
	);
	const binding = { ...incoming, from: { ...incoming.from, node: root.id } };
	const original = {
		...doc,
		nodes: [...doc.nodes, root],
		edges: [
			...doc.edges.map((edge) => (edge === incoming ? binding : edge)),
			{
				id: 'alternate-root-site',
				from: { node: 'occupied-site', port: 'structureSite' },
				to: { node: root.id, port: 'site' }
			}
		]
	};
	expect(readArchitectureGraph(original, options).ok).toBe(true);
	const replaced = createBodyPlacementDoc(original, [], [], [], [], [], [], extensions);
	expect(replaced.edges.filter(({ to }) => to.node === core.id)).toEqual([binding]);
	expect(new Set(replaced.edges.map(({ id }) => id)).size).toBe(replaced.edges.length);
	expect(readArchitectureGraph(replaced, options).ok).toBe(true);
});
