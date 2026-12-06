import { expect, test } from 'bun:test';
import { distance } from '../../core/geometry';
import { readWaterStorage } from '../../domain/module-body';
import { architectureSlots } from '../architecture-graph';
import {
	buildTestHouse,
	buildThreeScale,
	createArchitectureStudyEvaluator,
	readLayeredNeighborhood,
	tectonicScales,
	testHouseIds,
	testHouseSheets
} from './index';

const seed = 7;

test('all 27 rule sheets have a stable identity and generate founded results on the public graph', () => {
	expect(testHouseIds).toHaveLength(27);
	expect(new Set(testHouseIds).size).toBe(27);
	for (const id of testHouseIds) {
		const sheet = testHouseSheets[id];
		expect(sheet).toMatchObject({
			id,
			houseFacts: expect.any(String),
			signature: expect.any(String)
		});
		expect(sheet.rules.free.length).toBeGreaterThan(0);
		const first = buildTestHouse(seed, { id });
		const next = buildTestHouse(seed, { id });
		expect(first.gravity).toMatchObject({ balanced: true, unsupported: [] });
		expect(first.gravity.rejectedTransfers ?? []).toEqual([]);
		expect(first.gravity.appliedKN).toBeGreaterThan(0);
		expect(first.geometry.spanRejections ?? []).toEqual([]);
		expect(first.geometry.faces.length).toBeGreaterThan(0);
		expect(first.geometry).toEqual(next.geometry);
		expect(first.occupancy).toEqual(next.occupancy);
		expect(first.geometry.faces.every(({ slot }) => architectureSlots.includes(slot))).toBe(true);
	}
}, 60_000);

test('podium, shaft and crown reuse one graph across flat, ensemble and tower carriers', () => {
	const forms = tectonicScales.map((scale) => buildThreeScale(seed, { scale, storeyM: 3 }));
	expect(forms.map(({ bodies }) => bodies.map(({ id }) => id))).toEqual(
		Array(3).fill(['crown', 'podium', 'shaft'])
	);
	const [flat, ensemble, tower] = forms;
	const operations = ({ doc }: typeof flat) => doc.nodes.map(({ op }) => op);
	expect(operations(ensemble)).toEqual(operations(flat));
	expect(operations(tower)).toEqual(operations(flat));
	expect(tower.site.space.cells.length).toBeGreaterThan(ensemble.site.space.cells.length);
	expect(ensemble.occupancy.size).toBeGreaterThan(flat.occupancy.size);
});

test('the stepped union retains both cell footprints and publishes one body with a re-entrant face', () => {
	const run = buildTestHouse(seed, { id: 'th-01' });
	expect(run.pipelineDoc.nodes.map(({ op }) => op)).toContain('constraint-solve');
	expect([...new Set(run.occupancy.values())]).toEqual(['stepped-union']);
	expect(run.bodies).toHaveLength(1);
	const eastFaces = run.bodies[0].patches.filter(({ normal }) => normal[0] > 0.99);
	expect([...new Set(eastFaces.map(({ loop }) => loop[0][0]))].sort((a, b) => a - b)).toEqual([
		5, 10
	]);
	expect(
		run.bodies[0].ports.every(({ role }) => !role.across || !run.occupancy.has(role.across))
	).toBe(true);
});

test('the scaffold persists when its capsule unit is resized and the service spine transfers loads', () => {
	const a = buildTestHouse(1, { id: 'th-10' });
	const b = buildTestHouse(2, { id: 'th-10' });
	const carrier = (run: typeof a) => run.bodies.filter(({ id }) => id.endsWith('-pier'));
	const unit = (run: typeof a) => run.bodies.find(({ id }) => id === 'replaceable-unit-west');
	expect(carrier(a)).toEqual(carrier(b));
	expect(unit(a)?.patches).not.toEqual(unit(b)?.patches);
	expect(a.geometry.physicalBearings?.map(({ mode }) => mode)).toEqual([
		'compression',
		'compression'
	]);
	const spine = buildTestHouse(seed, { id: 'th-13' });
	expect(spine.geometry.physicalBearings?.map(({ mode }) => mode)).toEqual([
		'moment',
		'compression'
	]);
	expect(spine.pipelineDoc.nodes.some(({ op }) => /crane|rail/.test(op))).toBe(false);
});

test('nesting publishes a collared shell exit and a calibrated cut in the enclosed house', () => {
	const run = buildTestHouse(seed, { id: 'th-15' });
	const { geometry } = run;
	expect(geometry.pierces).toEqual([
		expect.objectContaining({ shell: 'outer-house', guest: 'penetrating-room' })
	]);
	expect(geometry.openings.map(({ host, kind }) => [host.body, kind])).toEqual([
		['outer-house', 'pierce'],
		['inner-court-house', 'recess'],
		['inner-court-house', 'recess']
	]);
	expect(geometry.faces.some(({ role }) => role === 'collar')).toBe(true);
	expect(run.bearing.graph.members).toContainEqual(
		expect.objectContaining({ from: 'body/inner-house', to: 'body/penetrating-room' })
	);
});

test('water storage width follows passport volume while the named ports survive the roof cut', () => {
	const base = buildTestHouse(seed, { id: 'th-23' });
	const [host] = base.bodies;
	const [storage] = readWaterStorage(host);
	const service = host.passport?.infrastructure;
	if (!service?.storage?.length) throw new RangeError('Expected a passport with storage');
	const [basin] = service.storage;
	const capacity = basin.capacity * 4;
	const expanded = buildTestHouse(seed, {
		id: 'th-23',
		passport: {
			infrastructure: { ...service, storage: [{ ...basin, capacity }] }
		}
	});
	const extent = ({ geometry }: typeof base) => {
		const [a, b] = geometry.openings[0].rimM;
		return distance(a, b);
	};
	expect(extent(expanded)).toBeCloseTo(extent(base) * 2, 4);
	expect(storage.inlets.map(({ service }) => service.id)).toEqual(['runoff']);
	expect(storage.outlets.map(({ service }) => service.id)).toEqual(['drain']);
	expect(readWaterStorage(expanded.bodies[0])[0].capacityM3).toBe(capacity);
});

test('the 250-cell layered grammar resolves unfrozen roof bays and measures the quarry reference', () => {
	const a = readLayeredNeighborhood(0);
	const b = readLayeredNeighborhood(7);
	expect(a.count).toBe(250);
	expect(a.reference.filter((tile) => tile !== 'air')).toHaveLength(163);
	expect(a.resolved).toEqual(readLayeredNeighborhood(0).resolved);
	expect(a.resolved).not.toEqual(b.resolved);
	expect(a.resolved.slice(0, 225)).toEqual(a.reference.slice(0, 225));
	expect(a.grammar.archetypes.map(({ id }) => id)).toEqual(['air', 'plinth', 'band', 'upper']);
	expect(Object.keys(a.windowCounts)).toHaveLength(86);
	expect(a.measurements.occupancy).toBeCloseTo(0.976, 3);
	expect(a.measurements.silhouettes[0]).toBeCloseTo(0.981, 3);
	expect(a.measurements.silhouettes[1]).toBeCloseTo(0.976, 3);
	expect(a.gravity).toMatchObject({ balanced: true, unsupported: [] });
});

test('tectonic-house resumes cleanly from a JSON checkpoint in a two-node graph', () => {
	const first = buildTestHouse(7, { id: 'th-14' });
	const second = buildTestHouse(7, { id: 'th-10' });
	const doc = {
		format: 'dataflow/1' as const,
		nodes: [
			{ ...first.doc.nodes[0], id: 'first' },
			{ ...second.doc.nodes[0], id: 'second' }
		],
		edges: [],
		outputs: {
			firstGeometry: { node: 'first', port: 'geometry' },
			firstBearing: { node: 'first', port: 'bearing' },
			firstGravity: { node: 'first', port: 'gravity' },
			secondGeometry: { node: 'second', port: 'geometry' }
		}
	};
	const evaluator = createArchitectureStudyEvaluator();
	const paused = evaluator.advanceGraph(doc, { stepLimit: 100, sliceSteps: 1 }, { seed: 7 });
	expect(paused).toMatchObject({ status: 'paused' });
	if (paused.status !== 'paused') return;
	const serialized = JSON.parse(JSON.stringify(paused.continuation));
	const resumed = evaluator.advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 100 },
		{ seed: 7 },
		serialized
	);
	const cold = evaluator.advanceGraph(doc, { stepLimit: 100, sliceSteps: 100 }, { seed: 7 });
	expect(resumed.status).toBe('complete');
	expect(cold.status).toBe('complete');
	if (resumed.status === 'complete' && cold.status === 'complete') {
		expect(resumed.output.outputs).toEqual(cold.output.outputs);
		const bearing = resumed.output.outputs.firstBearing as typeof first.bearing;
		expect(bearing.graph.members.length).toBeGreaterThan(0);
	}
}, 20_000);
