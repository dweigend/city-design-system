import { expect, test } from 'bun:test';
import {
	createGraphEvaluator,
	createOpRegistry,
	readGraphDoc,
	encodeGraphDoc,
	type GraphContinuation
} from '../../core/dataflow';
import { required } from '../../core/invariant';
import { buildFreeBody } from '../../domain/module-body';
import { runGravity } from '../../domain/structure';
import { architectureConnections } from '../architecture-connections';
import { type ArchitectureSite } from '../architecture-site';
import { readLoadPath, structuralSystems } from '../architecture-structure';
import { addressSpace, connectionExample, example, pipelineExample, plan } from './example';
import {
	addressSpaceOp,
	architectureGraph,
	architectureNodeSpecs,
	connectOp,
	architecturePipelineRegistry,
	createArchitecturePipelineDoc,
	createArchitectureGraphEvaluator,
	readFoundations
} from './index';

test('a version 3 address checkpoint lacking the basement level is rejected', () => {
	const sizing = { ...addressSpace, basement: true };
	const doc = createArchitecturePipelineDoc({
		addressSpace: sizing,
		suggestions: false,
		system: 'frame'
	});
	const current = addressSpaceOp.run(plan, sizing);
	if (!current.ok) throw new Error(current.message);
	const ground = required(
		current.value.space.cells.find(({ level }) => level === 0),
		'ground cell'
	);
	const options = {
		inputs: {
			plan: { revision: 'plan', value: plan },
			occupancy: { revision: 'ground', value: new Map([[ground.id, 'm1']]) },
			placed: { revision: 'empty', value: [] }
		}
	};
	const legacyAddress = {
		...addressSpaceOp,
		version: '3',
		checkpoint: {
			...addressSpaceOp.checkpoint,
			save(site: ArchitectureSite) {
				const snapshot = addressSpaceOp.checkpoint.save(site);
				const lattice = { ...snapshot.lattice };
				delete lattice.basementLevel;
				return { ...snapshot, lattice };
			}
		}
	};
	const legacy = createGraphEvaluator(
		createOpRegistry(
			architecturePipelineRegistry.ids.map((id) =>
				id === legacyAddress.id
					? legacyAddress
					: required(architecturePipelineRegistry.get(id), 'pipeline operation')
			)
		)
	);
	const budget = { stepLimit: doc.nodes.length, sliceSteps: 1 };
	const paused = legacy.advanceGraph(doc, budget, options);
	if (paused.status !== 'paused') throw new Error('Expected the address-space checkpoint');
	const saved: GraphContinuation = JSON.parse(JSON.stringify(paused.continuation));
	const evaluator = createArchitectureGraphEvaluator();
	const resumed = evaluator.advanceGraph(doc, budget, options, saved);
	expect(resumed.status).toBe('error');
	if (resumed.status === 'error') expect(resumed.code).toBe('invalid-continuation');
	const result = evaluator.evaluateGraph(doc, options);
	if (!result.ok) throw new Error(result.message);
	expect(result.value.outputs.occupancy).toBeInstanceOf(Map);
	expect((result.value.outputs.occupancy as ReadonlyMap<string, string>).size).toBe(2);
});

test.each([
	['2', 'the line hierarchy'],
	['3', 'the lattice-following frame'],
	['4', 'span support load paths'],
	['6', 'physical placement bearings'],
	['7', 'altered-body foundation checks'],
	['8', 'nominal pads on carved hosts'],
	['9', 'fitted frame bearings']
])('a version %s bearing checkpoint from before %s is rejected (PD-11)', (version) => {
	const doc = createArchitecturePipelineDoc({ addressSpace, suggestions: false, system: 'frame' });
	const current = addressSpaceOp.run(plan, addressSpace);
	if (!current.ok) throw new Error(current.message);
	const ground = required(
		current.value.space.cells.find(({ level }) => level === 0),
		'ground cell'
	);
	const options = {
		inputs: {
			plan: { revision: 'plan', value: plan },
			occupancy: { revision: 'ground', value: new Map([[ground.id, 'm1']]) },
			placed: { revision: 'empty', value: [] }
		}
	};
	const bear = required(architecturePipelineRegistry.get('bear'), 'bear operation');
	expect(bear.version).toBe('10');
	const legacy = createGraphEvaluator(
		createOpRegistry(
			architecturePipelineRegistry.ids.map((id) =>
				id === 'bear'
					? { ...bear, version }
					: required(architecturePipelineRegistry.get(id), 'pipeline operation')
			)
		)
	);
	const order = doc.nodes.map(({ id }) => id);
	const budget = { stepLimit: order.indexOf('bear') + 1, sliceSteps: 1 };
	const paused = legacy.advanceGraph(doc, budget, options);
	if (paused.status !== 'paused') throw new Error('Expected the bearing checkpoint');
	const saved: GraphContinuation = JSON.parse(JSON.stringify(paused.continuation));
	const resumed = createArchitectureGraphEvaluator().advanceGraph(doc, budget, options, saved);
	expect(resumed.status).toBe('error');
	if (resumed.status === 'error') expect(resumed.code).toBe('invalid-continuation');
});

test('library parameter specs cover the pipeline registry in order', () => {
	const described: readonly string[] = architectureNodeSpecs.map(({ op }) => op);
	expect(described).toEqual(architecturePipelineRegistry.ids);
});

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
	const patch = required(
		body.patches.find(({ across }) => across === site.bodies[1].cells[0]),
		'shared cap'
	);
	const port = required(
		body.ports.find(({ socket }) => socket === patch.id),
		'port on the shared cap'
	);
	const define = required(architectureGraph.get('define-port'), 'define-port operation');
	const match = required(architectureGraph.get('match-ports'), 'match-ports operation');
	const clearance = required(architectureGraph.get('check-clearance'), 'check-clearance operation');
	const connect = required(architectureGraph.get('connect'), 'connect operation');
	expect(define.run({ body, socket: patch.id })).toEqual({
		ok: true,
		value: port
	});
	expect(define.run({ body, socket: 'missing' })).toMatchObject({
		ok: false,
		code: 'invalid-port'
	});
	const spec = required(match.run(site).value[0], 'matching collar');
	expect(clearance.run({ site, spec })).toEqual({
		ok: true,
		value: true
	});
	const missing = {
		...spec,
		ends: [{ module: 'absent', socket: patch.id }, spec.ends[1]]
	} as const;
	expect(clearance.run({ site, spec: missing })).toEqual({
		ok: false,
		code: 'connection-rejected',
		message: 'missing port'
	});
	const connected = connect.run({ site, placed: [], ends: spec.ends }, { suggestions: false });
	expect(connected).toMatchObject({
		ok: true,
		value: {
			placed: [{ id: spec.id, kind: 'collar', source: 'placed' }],
			connections: [{ fit: { role: 'load' } }]
		}
	});
	if (!connected.ok) throw new Error(connected.message);
	const occupied = { ...site, occupiedPorts: [spec.ends[0]] };
	const suggestions = connect.run({ site: occupied, placed: [] }, { suggestions: true });
	if (!suggestions.ok) throw new Error(suggestions.message);
	expect(suggestions.value.connections.flatMap(({ spec }) => spec.ends)).not.toContainEqual(
		spec.ends[0]
	);
	const [placedCollar] = connected.value.placed;
	expect(
		connect.run({ site, placed: [placedCollar, placedCollar] }, { suggestions: false })
	).toMatchObject({
		ok: true,
		value: {
			placed: [{ id: spec.id, source: 'placed' }],
			connections: [{ spec: { id: spec.id } }]
		}
	});
	expect(connect.run({ site, placed: [spec] }, { suggestions: false })).toEqual({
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
	for (const cell of space.cells) {
		const { id, bay } = cell;
		expect(space.cell(id)).toBe(cell);
		expect(space.boundary(id)).toBe(cell.faces);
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
	const foundations = readFoundations(direct.site, direct.occupancy);
	expect(connections.connections.length).toBeGreaterThan(0);
	expect(gravity.reactedKN).toBeGreaterThan(0);

	const parsed = readGraphDoc(JSON.parse(encodeGraphDoc(doc)));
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
				expect(finished.nodes.bear).toStrictEqual({ layout, ...bearing, foundations });
				expect(finished.outputs.foundations).toStrictEqual(foundations);
				expect(finished.outputs.gravity).toStrictEqual(gravity);
			}
			return;
		}
		expect(result.status).toBe('paused');
		saved = JSON.parse(JSON.stringify(result.continuation));
	}
	throw new Error('Expected the graph to complete');
});

test('mutating site.parcelsByPlanCell on a published architecture evaluation does not corrupt the cache', () => {
	const { doc, options } = pipelineExample();
	const evaluator = createArchitectureGraphEvaluator();
	const first = evaluator.evaluateGraph(doc, options);
	if (!first.ok) throw new Error(first.message);
	const site = first.value.outputs.site as ArchitectureSite;
	const expectedSize = site.parcelsByPlanCell.size;
	expect(expectedSize).toBeGreaterThan(0);
	(site.parcelsByPlanCell as Map<string, readonly string[]>).clear();

	const second = evaluator.evaluateGraph(doc, options);
	if (!second.ok) throw new Error(second.message);
	const cachedSite = second.value.outputs.site as ArchitectureSite;
	expect(cachedSite.parcelsByPlanCell.size).toBe(expectedSize);
});

test('connect rejects a string suggestions flag from a saved graph', () => {
	const site = connectionExample();
	const params = JSON.parse('{"suggestions":"false"}') as Parameters<typeof connectOp.run>[1];
	expect(connectOp.run({ site, placed: [] }, params)).toMatchObject({
		ok: false,
		code: 'invalid-parameters'
	});
});

test('carved-only hosts keep nominal pads when their original floors survive', () => {
	const { site, occupancy, bodies } = connectionExample();
	const stock = readFoundations(site, occupancy);
	expect(stock.length).toBeGreaterThan(0);
	const carved = bodies.map((body) => ({ ...body, carved: true as const }));
	expect(readFoundations(site, occupancy, undefined, carved)).toEqual(stock);
	const noFloor = carved.map((body) => ({ ...body, patches: [] }));
	expect(readFoundations(site, occupancy, undefined, noFloor)).toEqual([]);
});

test('a single free frame plinth has no duplicate column footing', () => {
	const built = addressSpaceOp.run(plan, addressSpace);
	if (!built.ok) throw new RangeError(built.message);
	const site = built.value;
	const cell = required(
		site.space.cells.find(({ level }) => level === 0),
		'ground cell'
	);
	const floor = required(
		cell.faces.find(({ normal }) => normal[2] < 0),
		'cell floor'
	);
	const east = floor.loop.reduce((total, point) => total + point[0], 0) / floor.loop.length;
	const north = floor.loop.reduce((total, point) => total + point[1], 0) / floor.loop.length;
	const body = buildFreeBody({
		body: 'plinth',
		frame: 'world',
		originM: [east, north, site.lattice.datumZ],
		sizeM: [0.5, 0.5, 1],
		bearing: 'ground'
	});
	const input = {
		site: { ...site, rights: site.rights ?? [] },
		occupancy: new Map(),
		bodies: [body]
	};
	const frame = structuralSystems.layoutBearings('frame', input);
	expect(frame.freeBodyFootings?.length).toBeGreaterThan(0);
	expect(readFoundations(site, input.occupancy, frame, input.bodies)).toEqual([]);
});
