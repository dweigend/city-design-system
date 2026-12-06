import { expect, spyOn, test } from 'bun:test';
import { createGraphEvaluator, createOpRegistry, type GraphDoc } from '../dataflow';
import { Random } from '../random';
import * as bitSet from './bit-set';
import * as cellSupport from './cell-support';
import {
	defineConstraintSolverOp,
	resolveCellConstraints,
	type CellConstraintOptions
} from './index';
import { cycle, cycleGrammar, grammar, jsonRoundTrip, oneSlice, singleStep } from './fixtures.test';

test('backtracks and reproduces the assignment, steps and RNG state across sliced JSON restores', () => {
	const rng = Random.create({ seed: 1 });
	const original = rng.state;
	const full = resolveCellConstraints(cycle, cycleGrammar, rng, { budget: oneSlice });
	expect(full).toMatchObject({
		status: 'resolved',
		output: { assignments: ['a', 'm', 'z'].map((cellId) => ({ cellId, archetypeId: 'c' })) }
	});
	let sliced = resolveCellConstraints(cycle, cycleGrammar, rng, { budget: singleStep });
	let steps = 0;
	let sawContradiction = false;
	while (sliced.status === 'paused') {
		steps += sliced.stepsUsed;
		sawContradiction ||= sliced.continuation.state.hasContradiction;
		sliced = resolveCellConstraints(
			{ cells: [...cycle.cells].reverse(), edges: [...cycle.edges].reverse() },
			cycleGrammar,
			rng,
			{ budget: singleStep, continuation: jsonRoundTrip(sliced.continuation) }
		);
	}
	expect(sawContradiction).toBe(true);
	expect(sliced.status).toBe('resolved');
	if (sliced.status !== 'resolved') return;
	expect(JSON.stringify({ ...sliced, stepsUsed: steps + sliced.stepsUsed })).toBe(
		JSON.stringify(full)
	);
	expect(rng.state).toEqual(original);
});

test('distinguishes a proved contradiction from cumulative work and depth exhaustion', () => {
	const impossible = grammar({
		archetypes: cycleGrammar.archetypes.slice(0, 2),
		neighbors: cycleGrammar.neighbors.filter(({ from }) => from.archetypeId !== 'c')
	});
	const rng = Random.create();
	const stop = resolveCellConstraints(cycle, impossible, rng, {
		budget: { stepLimit: 1, sliceSteps: 1 }
	});
	expect(stop.status).toBe('budget-exhausted');
	if (stop.status !== 'budget-exhausted') return;
	expect(
		resolveCellConstraints(cycle, impossible, rng, {
			continuation: stop.continuation,
			budget: oneSlice
		}).status
	).toBe('unsatisfiable');

	const depthStop = resolveCellConstraints(cycle, cycleGrammar, rng, { maxBacktrackingDepth: 0 });
	expect(depthStop.status).toBe('budget-exhausted');
	if (depthStop.status !== 'budget-exhausted') return;
	expect(
		resolveCellConstraints(cycle, cycleGrammar, rng, {
			continuation: depthStop.continuation,
			budget: oneSlice
		}).status
	).toBe('resolved');
});

test('rejects mismatched and edited checkpoints and budgets preceding progress', () => {
	const rng = Random.create();
	const paused = resolveCellConstraints(cycle, cycleGrammar, rng, {
		budget: { ...oneSlice, sliceSteps: 2 }
	});
	if (paused.status !== 'paused') throw new Error('Expected partial progress');
	const { continuation } = paused;
	const resume = (options: CellConstraintOptions) =>
		resolveCellConstraints(cycle, cycleGrammar, rng, options);
	expect(resume({ continuation: { ...continuation, totalSteps: 0 } })).toMatchObject({
		status: 'invalid-input',
		code: 'invalid-continuation'
	});
	expect(
		resolveCellConstraints({ ...cycle, edges: [] }, cycleGrammar, rng, { continuation })
	).toMatchObject({ status: 'invalid-input', code: 'invalid-continuation' });
	expect(resume({ continuation, budget: { stepLimit: 1, sliceSteps: 1 } })).toMatchObject({
		status: 'invalid-input',
		code: 'invalid-budget'
	});
});

test('dataflow Op.advance preserves exact output on pause, JSON restore and a verified cache hit', () => {
	const op = defineConstraintSolverOp();
	const advance = op.advance;
	if (!advance) throw new Error('Expected a bounded operation');
	let calls = 0;
	const registry = createOpRegistry([
		{
			...op,
			advance: (...args: Parameters<typeof advance>) => {
				calls++;
				return advance(...args);
			}
		}
	]);
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [{ id: 'solve', op: op.id, params: { grammar: cycleGrammar } }],
		edges: [],
		inputs: [{ id: 'cells', to: { node: 'solve', port: 'graph' } }],
		outputs: { solution: { node: 'solve', port: 'resolution' } }
	};
	const options = { seed: 1, inputs: { cells: { revision: 'cycle/1', value: cycle } } };
	const fullEvaluator = createGraphEvaluator(registry);
	const full = fullEvaluator.advanceGraph(doc, oneSlice, options);
	expect(full.status).toBe('complete');
	const callsBeforeCache = calls;
	expect(fullEvaluator.advanceGraph(doc, oneSlice, options)).toEqual(full);
	expect(calls).toBe(callsBeforeCache);

	for (const roundTrip of [false, true]) {
		let evaluator = createGraphEvaluator(registry);
		let result = evaluator.advanceGraph(doc, singleStep, options);
		expect(result.status).toBe('paused');
		let steps = 0;
		while (result.status === 'paused') {
			steps += result.stepsUsed;
			if (roundTrip) evaluator = createGraphEvaluator(registry);
			const saved = roundTrip ? jsonRoundTrip(result.continuation) : result.continuation;
			result = evaluator.advanceGraph(doc, singleStep, options, saved);
		}
		expect(result.status).toBe('complete');
		if (result.status !== 'complete') return;
		expect(JSON.stringify({ ...result, stepsUsed: result.stepsUsed + steps })).toBe(
			JSON.stringify(full)
		);
	}
});

test('compiles cell supports once and reuses them across one-step JSON resumes', () => {
	const compile = spyOn(cellSupport, 'createCellSupports');
	try {
		const assembly = grammar(jsonRoundTrip(cycleGrammar));
		expect(compile).toHaveBeenCalledTimes(1);
		const rng = Random.create({ seed: 1 });
		let result = resolveCellConstraints(cycle, assembly, rng, { budget: singleStep });
		let pauses = 0;
		while (result.status === 'paused') {
			pauses++;
			result = resolveCellConstraints(cycle, assembly, rng, {
				budget: singleStep,
				continuation: jsonRoundTrip(result.continuation)
			});
		}
		expect(pauses).toBeGreaterThan(1);
		expect(result.status).toBe('resolved');
		expect(compile).toHaveBeenCalledTimes(1);
	} finally {
		compile.mockRestore();
	}
});

test('allocates sparse support rows linearly for 128 distinct archetype rules', () => {
	const count = 128;
	const archetypes = Array.from({ length: count }, (_, i) => ({
		id: `a-${i}`,
		weight: 1,
		ports: [{ id: `p-${i}`, type: `t-${i}`, direction: `d-${i}` }]
	}));
	const neighbors = archetypes.map(({ id, ports: [{ id: portId }] }) => ({
		from: { archetypeId: id, portId },
		to: { archetypeId: id, portId }
	}));
	const bits = spyOn(bitSet, 'createBits');
	try {
		const sparse = grammar({ archetypes, neighbors });
		expect(bits.mock.calls.length).toBeLessThanOrEqual(count * 8);
		const graph = {
			cells: [{ id: 'c0' }, { id: 'c1' }],
			edges: [{ from: { cellId: 'c0', direction: 'd-7' }, to: { cellId: 'c1', direction: 'd-7' } }]
		};
		expect(
			resolveCellConstraints(graph, sparse, Random.create(), { budget: oneSlice })
		).toMatchObject({
			status: 'resolved',
			output: {
				assignments: [
					{ cellId: 'c0', archetypeId: 'a-7' },
					{ cellId: 'c1', archetypeId: 'a-7' }
				]
			}
		});
	} finally {
		bits.mockRestore();
	}
});
