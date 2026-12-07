import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { readPortRef } from '../../domain/module-body';
import type { ConnectionSite } from '../../domain/module-connection';
import {
	bearOp,
	buildBodyInsertion,
	bodySpanOp,
	connectOp,
	readArchitectureGraph,
	type BodyModelGeometry,
	type BodyState
} from './index';
import { readInsertFixture } from './body-insert-example';

test('explicit sink publishes kept ports and rejects a cut socket at connect and span', () => {
	const { makeDoc, options, insert, structureSite, ends } = readInsertFixture();
	const doc = makeDoc([insert]);
	const result = readArchitectureGraph(doc, options);
	if (!result.ok) throw new Error(result.message);
	const geometry = result.value.outputs.geometry as BodyModelGeometry;
	const author = required(
		doc.nodes.find(({ op }) => op === 'body-insert'),
		'insert node'
	);
	expect(geometry.cutPorts).toContainEqual({
		source: ends[0],
		sourceFace: insert.hosts[0],
		cut: author.id,
		status: 'rejected'
	});
	for (const { source, face } of geometry.cutPorts.filter((record) => record.status === 'kept')) {
		expect(geometry.ports.map(readPortRef)).toContainEqual(source);
		expect(geometry.faces.map(({ id }) => id)).toContainEqual(face);
	}
	expect(geometry.cutPorts.some(({ status }) => status === 'kept')).toBe(true);
	const sites = result.value.nodes['placed-site'] as { connectionSite: ConnectionSite };
	expect(
		connectOp.run({ site: sites.connectionSite, placed: [], ends }, { suggestions: false })
	).toMatchObject({ ok: false, code: 'cut-port-rejected' });
	const state = result.value.nodes[author.id] as BodyState;
	expect(
		bodySpanOp.run({ state, site: structureSite }, { version: 'body-model/1', mode: 'deck', ends })
	).toMatchObject({ ok: false, code: 'cut-port-rejected' });
});

test('a relocated identity guest cannot use its former ground contact or nominal frame joints', () => {
	const { makeDoc, options, insert, structureSite } = readInsertFixture();
	const result = readArchitectureGraph(makeDoc([insert]), options);
	if (!result.ok) throw new Error(result.message);
	const state = result.value.nodes[encodeKey(['body-insert', 'guest', insert.guest])] as BodyState;
	const guest = required(
		state.bodies.find(({ id }) => id === insert.guest),
		'inserted guest'
	);
	expect(guest.inserted).toBe(true);
	expect(guest.placement).toBeUndefined();
	const site = { ...structureSite, bodies: state.bodies };
	const frame = bearOp.run({ site, connections: [] }, { system: 'frame' });
	if (!frame.ok) throw new Error(frame.message);
	expect(frame.value.layout.cellJoints.get(guest.cells[0])).toEqual(['body/guest']);
	expect(frame.value.graph.joints.some(({ id }) => id === 'ground/guest')).toBe(false);
	const stack = bearOp.run({ site, connections: [] }, { system: 'stack' });
	if (!stack.ok) throw new Error(stack.message);
	const stock = bearOp.run({ site: structureSite, connections: [] }, { system: 'stack' });
	if (!stock.ok) throw new Error(stock.message);
	expect(stack.value.graph.joints.some(({ id }) => id === 'ground/guest')).toBe(false);
	const cell = guest.cells[0];
	expect(stock.value.foundations.some(({ id }) => id.includes(cell))).toBe(true);
	expect(stack.value.foundations.some(({ id }) => id.includes(cell))).toBe(false);
});

test('an explicit pierce anchors before cutting its shell and keeps IDs when nodes are reordered', () => {
	const { makeDoc, options, insert } = readInsertFixture(1);
	const shellDoc = makeDoc([], true);
	const shellRun = readArchitectureGraph(shellDoc, options);
	if (!shellRun.ok) throw new Error(shellRun.message);
	const geometry = shellRun.value.outputs.geometry as BodyModelGeometry;
	const plate = required(
		geometry.faces.find(
			({ parent, id, outerM }) =>
				parent === 'shell' && id.face.endsWith('/outer') && outerM.every(([x]) => x > 0)
		),
		'east shell plate'
	);
	const pierce = { ...insert, mode: 'pierce', hosts: [...insert.hosts, plate.id] } as const;
	const doc = makeDoc([pierce], true);
	const first = readArchitectureGraph(doc, options);
	const reordered = readArchitectureGraph({ ...doc, nodes: doc.nodes.toReversed() }, options);
	if (!first.ok || !reordered.ok)
		throw new Error(JSON.stringify([first, reordered].filter(({ ok }) => !ok)));
	const output = first.value.outputs.geometry as BodyModelGeometry;
	const replay = reordered.value.outputs.geometry as BodyModelGeometry;
	expect(output.openings).toHaveLength(1);
	expect(replay.openings.map(({ id }) => id)).toEqual(output.openings.map(({ id }) => id));
	expect(replay.faces.map(({ id }) => id)).toEqual(output.faces.map(({ id }) => id));
	expect(
		readArchitectureGraph(
			makeDoc([{ ...pierce, hosts: [plate.id, ...insert.hosts] }], true),
			options
		)
	).toMatchObject({ ok: false, message: expect.stringContaining('box host first') });
});

test('a failed second host leaves the input state intact and allows an unchanged retry', () => {
	const { makeDoc, options, insert, ends } = readInsertFixture();
	const base = readArchitectureGraph(makeDoc([]), options);
	if (!base.ok) throw new Error(base.message);
	const state = base.value.nodes[encodeKey(['body-placement', 'body', 'guest'])] as BodyState;
	const snapshot = structuredClone(state);
	const params = { ...insert, version: 'body-model/1' } as const;
	const [first] = insert.hosts;
	const [, { module: body, socket: face }] = ends;
	expect(
		readArchitectureGraph(makeDoc([{ ...insert, hosts: [first, { body, face }] }]), options)
	).toMatchObject({ ok: false, nodeId: encodeKey(['body-insert', 'guest', insert.guest]) });
	expect(
		buildBodyInsertion(state, { ...params, hosts: [first, { body, face }] }, 'attempt')
	).toMatchObject({ ok: false, message: expect.stringContaining('peer') });
	expect(state).toEqual(snapshot);
	expect(buildBodyInsertion(state, params, 'attempt').ok).toBe(true);
});
