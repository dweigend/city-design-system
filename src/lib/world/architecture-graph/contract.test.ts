import { expect, test } from 'bun:test';
import { readLoadPath } from '../architecture-structure';
import { connectionExample, example } from './example';
import { addressSpaceOp, architectureGraph } from './index';

test('the first registered operation exposes the shared plan-to-site pipeline', () => {
	expect(architectureGraph.ids[0]).toBe('address-space');
	expect(architectureGraph.get('address-space')).toBe(addressSpaceOp);
	expect(addressSpaceOp.ports).toEqual({ inputs: ['plan'], outputs: ['site'] });
	const result = example();
	if (!result?.ok) throw new Error('Expected the fixed site');
	expect(result.value.space.cells.map(({ id }) => id)).toEqual(
		result.value.lattice.solids.map(({ id }) => id)
	);
});

test('the operation forwards a declared plan error', () => {
	expect(
		addressSpaceOp.run(
			{ kind: 'subgrid', variant: 'frontage-strip', parcels: [] },
			{ lattice: 'box', sizing: { datumZ: 0, levelHeightM: 3 } }
		)
	).toMatchObject({ ok: false, code: 'empty-plan' });
});

test('the registered port, matching, clearance and connection operations share one fixture', () => {
	expect(architectureGraph.ids).toEqual([
		'address-space',
		'define-port',
		'match-ports',
		'check-clearance',
		'connect',
		'bear',
		'gravity'
	]);
	const site = connectionExample();
	const [body] = site.bodies;
	const patch = body.patches.find(({ across }) => across === site.bodies[1].cells[0]);
	if (!patch) throw new Error('Expected a shared cap');
	const port = body.ports.find(({ socket }) => socket === patch.id);
	if (!port) throw new Error('Expected a port on the shared cap');
	const define = architectureGraph.get('define-port');
	expect(define?.run({ body, socket: patch.id })).toEqual({
		ok: true,
		value: port
	});
	expect(define?.run({ body, socket: 'missing' })).toMatchObject({
		ok: false,
		code: 'invalid-port'
	});
	const matches = architectureGraph.get('match-ports')?.run(site);
	const spec = matches?.value[0];
	if (!spec) throw new Error('Expected one matching collar');
	expect(architectureGraph.get('check-clearance')?.run({ site, spec })).toEqual({
		ok: true,
		value: true
	});
	const missing = {
		...spec,
		ends: [{ module: 'absent', socket: patch.id }, spec.ends[1]]
	} as const;
	expect(architectureGraph.get('check-clearance')?.run({ site, spec: missing })).toEqual({
		ok: false,
		code: 'connection-rejected',
		message: 'missing port'
	});
	const connected = architectureGraph
		.get('connect')
		?.run({ site, placed: [], ends: spec.ends }, { suggestions: false });
	expect(connected).toMatchObject({
		ok: true,
		value: {
			placed: [{ id: spec.id, kind: 'collar', source: 'placed' }],
			connections: [{ fit: { role: 'load' } }]
		}
	});
	if (!connected?.ok) throw new Error('Expected placed collar');
	const [placedCollar] = connected.value.placed;
	expect(
		architectureGraph
			.get('connect')
			?.run({ site, placed: [placedCollar, placedCollar] }, { suggestions: false })
	).toMatchObject({
		ok: true,
		value: {
			placed: [{ id: spec.id, source: 'placed' }],
			connections: [{ spec: { id: spec.id } }]
		}
	});
	expect(
		architectureGraph.get('connect')?.run({ site, placed: [spec] }, { suggestions: false })
	).toEqual({
		ok: true,
		value: { placed: [], connections: [], placement: undefined }
	});
});

test('bear and gravity execute the same stack pipeline as the direct library entry', () => {
	const fixture = connectionExample();
	const bear = architectureGraph.get('bear');
	const gravity = architectureGraph.get('gravity');
	if (!bear || !gravity) throw new Error('Missing structural operations');
	const bearings = bear.run({ site: fixture, connections: [] }, { system: 'stack' }).value;
	const result = gravity.run(bearings).value;
	expect(bearings.layout.cellJoints.size).toBe(fixture.occupancy.size);
	expect(result.reactedKN).toBe(result.appliedKN);
	expect(result.reactedKN).toBeGreaterThan(0);
	expect(result).toEqual(readLoadPath('stack', fixture, []).gravity);
});
