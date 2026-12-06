import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { buildFreeBody, type ModuleBody } from '../../domain/module-body';
import {
	buildBodyInsertion,
	createBodyPlacementDoc,
	type BodyModelGeometry,
	type BodyState
} from './index';
import { physicalGraphExample, physicalNodes } from './physical-example';

const version = 'body-model/1' as const;

test('body-support continues a compression strut from a free body into an explicit lower aperture', () => {
	const [core] = physicalNodes;
	const { evaluation } = physicalGraphExample([
		core,
		{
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
		},
		{
			id: 'strut',
			op: 'body-support',
			params: {
				version,
				seat: { module: 'raised', socket: 'base' },
				bearing: { module: 'core', socket: 'top' }
			}
		}
	]);
	if (!evaluation.ok) throw new RangeError(evaluation.message);
	const geometry = evaluation.value.outputs.geometry as BodyModelGeometry;
	expect(geometry.physicalBearings?.[0].mode).toBe('compression');
	expect(evaluation.value.outputs.gravity).toMatchObject({ unsupported: [], balanced: true });
});

test.each(['sink', 'pierce'] as const)(
	'body-insert uses authoritative non-box material in %s mode',
	(mode) => {
		const host = buildFreeBody({
			body: 'host',
			frame: 'world',
			originM: [0, 0, 0],
			sizeM: [8, 8, 4],
			bearing: 'ground',
			profile: [
				[0, 0],
				[1, 0],
				[1, 0.6],
				[0.6, 1],
				[0, 1]
			]
		});
		const guest = buildFreeBody({
			body: 'pod',
			frame: 'world',
			originM: [-6, -6, 0],
			sizeM: [1, 1, 7],
			bearing: 'attached',
			profile: [
				[0, 0],
				[1, 0],
				[0.5, 1]
			]
		});
		const state: BodyState = { bodies: [host, guest], placed: [] };
		const result = buildBodyInsertion(
			state,
			{
				version,
				mode,
				guest: guest.id,
				hosts: [{ body: host.id, face: 'top' }],
				prism: { exits: { host: 'base' } },
				depthM: mode === 'pierce' ? 5 : 1,
				clearanceM: 0.05
			},
			'insert-prism'
		);
		if (!result.ok) throw new RangeError(result.message);
		const [cut, inserted]: readonly ModuleBody[] = result.value.bodies;
		expect(cut.physical?.voids).toHaveLength(1);
		expect(inserted.inserted).toBe(true);
		expect(result.value.openings).toHaveLength(mode === 'pierce' ? 2 : 1);
		expect(host.physical?.voids).toBeUndefined();
	}
);

test('a finite guest spanning Z -1 to 6 cannot pierce a second host at Z 10 to 12', () => {
	const build = (body: string, z: number, sizeM: Vec3) =>
		buildFreeBody({ body, frame: 'world', originM: [0, 0, z], sizeM, bearing: 'ground' });
	const first = build('first', 0, [8, 8, 4]);
	const second = build('second', 10, [8, 8, 2]);
	const guest = build('guest', 0, [1, 1, 7]);
	const state: BodyState = { bodies: [first, second, guest], placed: [], openings: [] };
	const hosts = [
		{ body: first.id, face: 'top' },
		{ body: second.id, face: 'top' }
	] as const;
	const before = structuredClone(state);
	const result = buildBodyInsertion(
		state,
		{
			version,
			mode: 'pierce',
			guest: guest.id,
			hosts,
			prism: { exits: { first: 'base', second: 'base' } },
			depthM: 5,
			clearanceM: 0.05
		},
		'too-far'
	);
	expect(result).toMatchObject({
		ok: false,
		message: expect.stringContaining('entry of host second')
	});
	expect(state).toEqual(before);
	expect(state.openings).toHaveLength(0);
});

test('a compression strut on a sink guest publishes cleanly and reserves its seat port', () => {
	const free = (body: string, originM: Vec3, sizeM: Vec3, bearing: 'ground' | 'attached') => ({
		id: body,
		op: 'body-free' as const,
		params: { version, body, frame: 'world', originM, sizeM, bearing }
	});
	const { evaluation } = physicalGraphExample([
		free('host', [-8, -8, 0], [3, 3, 6], 'ground'),
		free('plinth', [-5, -8, 0], [3, 3, 1], 'ground'),
		free('guest', [0, 0, 0], [2, 2, 2], 'attached'),
		{
			id: 'sink',
			op: 'body-insert',
			params: {
				version,
				mode: 'sink',
				guest: 'guest',
				hosts: [{ body: 'host', face: encodeKey(['side', '1']) }],
				prism: { guestFace: encodeKey(['side', '1']) },
				depthM: 0.5,
				clearanceM: 0.05
			}
		},
		{
			id: 'strut',
			op: 'body-support',
			params: {
				version,
				seat: { module: 'guest', socket: 'base' },
				bearing: { module: 'plinth', socket: 'top' }
			}
		}
	]);
	expect(evaluation).toMatchObject({ ok: true });
	if (!evaluation.ok) return;
	expect(evaluation.value.outputs.gravity).toMatchObject({ unsupported: [], balanced: true });
	const placed = evaluation.value.nodes['placed-site'] as {
		connectionSite: { occupiedPorts?: readonly { module: string; socket: string }[] };
	};
	expect(placed.connectionSite.occupiedPorts).toContainEqual({ module: 'guest', socket: 'base' });
});

test('reapplying createBodyPlacementDoc with an external state input creates no duplicate edges', () => {
	const [core] = physicalNodes;
	const doc = {
		format: 'dataflow/1' as const,
		nodes: [core, { id: 'placed-site', op: 'placed-site' }],
		inputs: [
			{ id: 'ext-state', kind: 'body-state', to: { node: core.id, port: 'state' } },
			{ id: 'ext-site', kind: 'structure-site', to: { node: 'placed-site', port: 'site' } }
		],
		edges: [
			{
				id: '["placed-site","state"]',
				from: { node: core.id, port: 'state' },
				to: { node: 'placed-site', port: 'state' }
			}
		],
		outputs: { aliasedGeometry: { node: 'placed-site', port: 'geometry' } }
	};
	const cleared = createBodyPlacementDoc(doc, [], [], [], [], [], [], []);
	expect(cleared.inputs).toContainEqual({
		id: 'ext-state',
		kind: 'body-state',
		to: { node: 'placed-site', port: 'state' }
	});
	const rebuilt = createBodyPlacementDoc(cleared, [], [], [], [], [], [], [core]);
	const reapplied = createBodyPlacementDoc(rebuilt, [], [], [], [], [], [], [core]);
	expect(reapplied.nodes.some(({ op }) => op === 'body-state')).toBe(false);
	expect(new Set(reapplied.edges.map(({ id }) => id)).size).toBe(reapplied.edges.length);
	expect(reapplied.edges.some(({ to }) => to.node === core.id && to.port === 'state')).toBe(false);
	expect(reapplied.inputs).toContainEqual({
		id: 'ext-state',
		kind: 'body-state',
		to: { node: core.id, port: 'state' }
	});
});
