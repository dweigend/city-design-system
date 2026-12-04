import { expect, test } from 'bun:test';
import { parseGraphDoc, serializeGraphDoc, type GraphContinuation } from '../../core/dataflow';
import { required } from '../../core/invariant';
import { readBayCells, readNeighbors } from '../../domain/address-space';
import { moduleOccupancy, readModuleBodies } from '../../domain/module-body';
import { TerrainGrid } from '../../domain/terrain-grid';
import { runGravity } from '../../domain/structure';
import { architectureConnections } from '../architecture-connections';
import { type ArchitectureSite } from '../architecture-site';
import { readLoadPath, readUnsupportedModules, structuralSystems } from '../architecture-structure';
import { connectionExample, example, pipelineExample } from './example';
import { addressSpaceOp, architectureGraph, createArchitectureGraphEvaluator } from './index';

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
	const bearing = bear.run({ site: fixture, connections: [] }, { system: 'stack' });
	if (!bearing.ok) throw new Error(bearing.message);
	const bearings = bearing.value;
	const result = gravity.run(bearings).value;
	expect(bearings.layout.cellJoints.size).toBe(fixture.occupancy.size);
	expect(result.reactedKN).toBe(result.appliedKN);
	expect(result.reactedKN).toBeGreaterThan(0);
	expect(result).toEqual(readLoadPath('stack', fixture, []).gravity);
});

test('nested carrier rights, a collar and a gangway feed frame and stack gravity', () => {
	const grid = TerrainGrid.create({
		variant: 'square',
		seed: 1201,
		site: { origin: [0, 0], bearing: 0, length: 60, width: 48 },
		parameters: { cellSize: 12 },
		heightAt: () => 0
	});
	const first = grid.cells[0];
	const second = required(
		first.neighbors.find((id) => id !== null),
		'adjacent parcel'
	);
	const parcelIds = [first.id, second];
	const plan = {
		kind: 'nested',
		grid,
		variant: 'corner-quad',
		levels: 3,
		parcelIds,
		options: { refinementRounds: 0 }
	} as const;
	const sizing = { lattice: 'braced', sizing: { datumZ: 0, levelHeightM: 3 } } as const;
	const common = addressSpaceOp.run({ ...plan, sharedRights: [parcelIds] }, sizing);
	const separate = addressSpaceOp.run(plan, sizing);
	if (!common.ok || !separate.ok) throw new Error('Expected addressed nested sites');
	const site = { ...common.value, rights: required(common.value.rights, 'shared rights') };
	const restricted = {
		...separate.value,
		rights: required(separate.value.rights, 'separate rights')
	};
	const { space } = site;
	const seamCell = required(
		space.cells.find(
			({ id, level, parcels }) =>
				level === 0 &&
				parcels[0] === first.id &&
				readNeighbors(space, id).some((next) => {
					const cell = space.cell(next);
					return cell?.level === 0 && cell.parcels[0] === second;
				})
		),
		'first seam bay'
	);
	const across = required(
		readNeighbors(space, seamCell.id)
			.map((id) => space.cell(id))
			.find((cell) => cell?.level === 0 && cell.parcels[0] === second),
		'second seam bay'
	);
	const at = (plan: string, level: number) =>
		required(readBayCells(space, `${plan}/level/${level}`)[0], 'box bay');
	const a = at(seamCell.planCells[0], 1);
	const b = at(across.planCells[0], 1);
	const farSide = required(
		readNeighbors(space, a.id)
			.map((id) => space.cell(id))
			.find((cell) => cell?.level === 1 && cell.parcels[0] === first.id),
		'floating bay'
	);
	const start = moduleOccupancy.addCell(site, new Map(), a.id, 1);
	for (const [fixture, joins] of [
		[site, true],
		[restricted, false]
	] as const) {
		const next = moduleOccupancy.addCell(
			fixture,
			start.occupancy,
			b.id,
			start.counter,
			start.module
		);
		expect(next.module === start.module).toBe(joins);
	}

	const occupancy = new Map([
		[seamCell.id, 'm1'],
		[across.id, 'm2'],
		[a.id, 'm3'],
		[b.id, 'm3'],
		[farSide.id, 'm4']
	]);
	const bodies = readModuleBodies(site, occupancy);
	const span = required(
		bodies.find(({ id }) => id === 'm3'),
		'shared body'
	);
	expect(new Set(span.cells.flatMap((id) => space.cell(id)?.parcels ?? []))).toEqual(
		new Set(parcelIds)
	);
	const connectionSite = { site, occupancy, bodies };
	const connect = required(architectureGraph.get('connect'), 'connect operation');
	const bear = required(architectureGraph.get('bear'), 'bear operation');
	const gravity = required(architectureGraph.get('gravity'), 'gravity operation');
	const suggested = connect.run({ site: connectionSite, placed: [] }, { suggestions: true }).value;
	const collar = required(
		suggested.connections.find(({ fit, spec }) => spec.kind === 'collar' && fit.role === 'load'),
		'vertical collar'
	);
	const placed = connect.run(
		{ site: connectionSite, placed: [], ends: collar.spec.ends },
		{ suggestions: false }
	).value;
	expect(placed.placement?.kind).toBe('collar');
	for (const system of ['frame', 'stack']) {
		const bearing = bear.run({ site: connectionSite, connections: placed.connections }, { system });
		if (!bearing.ok) throw new Error(bearing.message);
		const bearings = bearing.value;
		const routed = gravity.run(bearings).value;
		expect(routed.appliedKN).toBeGreaterThan(0);
		expect([...readUnsupportedModules(bearings.layout, occupancy, routed)]).toEqual(
			system === 'frame' ? [] : ['m4']
		);
	}

	const acrossGround = space.cells.filter(
		({ level, parcels }) => level === 0 && parcels[0] === second
	);
	const gangways = acrossGround.flatMap(({ id }) => {
		const occupancy = new Map([
			[seamCell.id, 'm1'],
			[id, 'm2']
		]);
		const fixture = { site, occupancy, bodies: readModuleBodies(site, occupancy) };
		const layout = connect.run({ site: fixture, placed: [] }, { suggestions: true }).value;
		return layout.connections.flatMap(({ spec }) =>
			spec.kind === 'gangway'
				? [
						connect.run({ site: fixture, placed: [], ends: spec.ends }, { suggestions: false })
							.value
					]
				: []
		);
	});
	expect(gangways).toContainEqual(
		expect.objectContaining({
			placement: expect.objectContaining({ kind: 'gangway', source: 'placed' }),
			connections: [{ spec: expect.anything(), fit: expect.objectContaining({ role: 'passage' }) }]
		})
	);
});

test('bear returns a declared result for an unknown structural system', () => {
	const bear = required(architectureGraph.get('bear'), 'bear operation');
	expect(
		bear.run({ site: connectionExample(), connections: [] }, { system: 'absent' })
	).toMatchObject({
		ok: false,
		code: 'unknown-system'
	});
});

function expectMatchingSite(actual: ArchitectureSite, expected: ArchitectureSite) {
	const { space, ...site } = actual;
	const { space: expectedSpace, ...expectedSite } = expected;
	expect(site).toStrictEqual(expectedSite);
	expect(space.cells).toStrictEqual(expectedSpace.cells);
	for (const { id, bay } of expectedSpace.cells) {
		expect(space.cell(id)).toStrictEqual(expectedSpace.cell(id));
		expect(space.boundary(id)).toStrictEqual(expectedSpace.boundary(id));
		expect(space.bayCells(bay)).toStrictEqual(expectedSpace.bayCells(bay));
	}
}

test('the serialized architecture pipeline agrees with direct site, connection, bearing and gravity calls', () => {
	const { doc, options, evaluation } = pipelineExample();
	if (!evaluation.ok) throw new Error(evaluation.message);
	const direct = connectionExample();
	const siteResult = example();
	if (!siteResult?.ok) throw new Error('Expected addressed site');
	const connections = architectureConnections.connect(
		{ site: direct, placed: [] },
		{ suggestions: true }
	);
	const layout = structuralSystems.layoutBearings('stack', direct);
	const bearing = structuralSystems.resolveStructure(
		'stack',
		layout,
		connections.connections,
		direct
	);
	const gravity = runGravity(bearing.graph, bearing.loads, bearing.transfers);
	expect(connections.connections.length).toBeGreaterThan(0);
	expect(gravity.reactedKN).toBeGreaterThan(0);

	const parsed = parseGraphDoc(JSON.parse(serializeGraphDoc(doc)));
	if (!parsed.ok) throw new Error(parsed.message);
	let saved: GraphContinuation | undefined;
	for (let i = 0; i < doc.nodes.length; i++) {
		const result = createArchitectureGraphEvaluator().advanceGraph(
			parsed.value,
			{ stepLimit: doc.nodes.length, sliceSteps: 1 },
			options,
			saved
		);
		if (result.status === 'error') throw new Error(result.message);
		expect(result.stepsUsed).toBe(1);
		if (result.status === 'complete') {
			expect(i).toBe(doc.nodes.length - 1);
			for (const finished of [evaluation.value, result.output]) {
				expectMatchingSite(finished.outputs.site as ArchitectureSite, siteResult.value);
				expect(finished.nodes.connect).toStrictEqual(connections);
				expect(finished.nodes.bear).toStrictEqual({ layout, ...bearing });
				expect(finished.outputs.gravity).toStrictEqual(gravity);
			}
			return;
		}
		expect(result.status).toBe('paused');
		saved = JSON.parse(JSON.stringify(result.continuation));
	}
	throw new Error('Expected the graph to complete');
});
