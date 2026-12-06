import { readNeighbors } from '../../domain/address-space';
import { required } from '../../core/invariant';
import { expect, test } from 'bun:test';
import type { GraphContinuation, GraphDoc } from '../../core/dataflow';
import type { ModuleBody } from '../../domain/module-body';
import { createArchitectureGraphEvaluator, readArchitectureGraph } from './index';
import { constraintFixture, galleryGrammar } from './constraint-example';

function resume(doc: GraphDoc, options: ReturnType<typeof constraintFixture>['options']) {
	const budget = { stepLimit: 100, sliceSteps: 1 };
	let run = createArchitectureGraphEvaluator().advanceGraph(doc, budget, options);
	let active = 0;
	while (run.status === 'paused') {
		if (run.continuation.active) active++;
		const saved: GraphContinuation = JSON.parse(JSON.stringify(run.continuation));
		run = createArchitectureGraphEvaluator().advanceGraph(doc, budget, options, saved);
	}
	expect(active).toBeGreaterThan(0);
	if (run.status !== 'complete') throw new RangeError(JSON.stringify(run));
	return run.output;
}

test('cell WFC checkpoints JSON-resume through the addressed pipeline, merging a stepped body', () => {
	const fixture = constraintFixture();
	const doc = fixture.makeDoc();
	const full = readArchitectureGraph(doc, fixture.options);
	if (!full.ok) throw new RangeError(full.message);
	const sliced = resume(doc, fixture.options);
	expect(sliced.outputs.constraintResolution).toEqual(full.value.outputs.constraintResolution);
	expect(sliced.outputs.constraintDelta).toEqual(full.value.outputs.constraintDelta);
	expect(sliced.outputs.constraintDelta).toContainEqual({
		cell: fixture.removed,
		from: 'delete',
		to: null
	});
	expect(sliced.outputs.occupancy).toEqual(
		new Map([
			[fixture.base, 'existing'],
			[fixture.across, 'existing'],
			[fixture.above, 'existing']
		])
	);
	const occupied = full.value.nodes['occupied-site'] as {
		structureSite: { bodies: readonly ModuleBody[] };
	};
	const [stepped] = occupied.structureSite.bodies;
	expect(occupied.structureSite.bodies).toHaveLength(1);
	expect(stepped.cells).toHaveLength(3);
	expect(
		stepped.ports.every(({ role }) => !role.across || !stepped.cells.includes(role.across))
	).toBe(true);
});

test('merge cannot overwrite a frozen cell and leaves the input occupancy intact', () => {
	const fixture = constraintFixture();
	const doc = fixture.makeDoc({
		...fixture.parameters,
		merges: [{ into: 'new', owners: ['new', 'existing'] }]
	});
	const result = readArchitectureGraph(doc, fixture.options);
	expect(result).toMatchObject({
		ok: false,
		nodeId: 'constraint-solve',
		code: 'invalid-parameters'
	});
	expect(fixture.options.inputs.occupancy.value.get(fixture.base)).toBe('existing');
});

test('port aggregation publishes indexed placement deltas with the same continuation semantics', () => {
	const fixture = constraintFixture();
	const upper = required(
		readNeighbors(fixture.site.space, fixture.across).find(
			(id) => fixture.site.space.cell(id)?.level === 1
		),
		'upper neighbor'
	);
	const doc = fixture.makeDoc({
		mode: 'ports',
		grammar: galleryGrammar,
		cells: [fixture.across, upper],
		seeds: [{ id: 'core-exit', archetypeId: 'gallery', portId: 'exit', cell: fixture.base }],
		field: { gallery: 2 },
		effects: [{ archetype: 'gallery', action: 'occupy' }]
	});
	const full = readArchitectureGraph(doc, fixture.options);
	if (!full.ok) throw new RangeError(full.message);
	const sliced = resume(doc, fixture.options);
	expect(sliced.outputs.constraintResolution).toEqual(full.value.outputs.constraintResolution);
	expect(sliced.outputs.constraintDelta).toEqual(full.value.outputs.constraintDelta);
	expect(sliced.outputs.constraintDelta).toHaveLength(2);
});

test('budget exhaustion and impossible port choices remain distinct', () => {
	const fixture = constraintFixture();
	const doc = fixture.makeDoc({
		mode: 'ports',
		grammar: galleryGrammar,
		cells: [fixture.across],
		seeds: [{ id: 'core-exit', archetypeId: 'gallery', portId: 'exit' }],
		field: { gallery: 0 }
	});
	const evaluator = createArchitectureGraphEvaluator();
	const budget = { stepLimit: 1, sliceSteps: 1 };
	expect(evaluator.advanceGraph(doc, budget, fixture.options).status).toBe('budget-exhausted');
	expect(evaluator.evaluateGraph(doc, fixture.options)).toMatchObject({
		ok: false,
		code: 'unsatisfiable'
	});
});
