import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../core/dataflow';
import {
	createArchitectureStudyEvaluator,
	readFrameStudy,
	readPierceStudy,
	readShellStudy,
	readSinkStudy,
	readSpanStudy
} from './index';

test.each([
	{
		id: 'ensemble-frames',
		seed: 3,
		run: () => readFrameStudy(3, { rule: 'individual' })
	},
	{
		id: 'sink-house',
		seed: 9,
		run: () => readSinkStudy(9, {})
	},
	{
		id: 'span-ensemble',
		seed: 42,
		run: () => readSpanStudy(42)
	},
	{
		id: 'shell-ensemble',
		seed: 19,
		run: () => readShellStudy(19)
	},
	{
		id: 'pierce-ensemble',
		seed: 4,
		run: () => readPierceStudy(4)
	}
])('$id resumes with the same choices and geometry as an uninterrupted run', (baseline) => {
	const { doc, inputs } = baseline.run();
	const options = { seed: baseline.seed, inputs };
	const first = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 1 },
		options
	);
	if (first.status !== 'paused') throw new Error('Expected the serialized recipe checkpoint');
	const resumed = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 100 },
		options,
		JSON.parse(JSON.stringify(first.continuation))
	);
	const cold = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 100 },
		options
	);
	if (resumed.status !== 'complete' || cold.status !== 'complete')
		throw new Error('Expected both study runs to complete');
	expect(resumed.output.nodes[baseline.id]).toEqual(cold.output.nodes[baseline.id]);
	expect(resumed.output.outputs.geometry).toEqual(cold.output.outputs.geometry);
});

test.each([
	['span-ensemble', 'layout'],
	['random-house', 'house']
])('%s rejects an obsolete config revision at its node', (op, port) => {
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{
				id: 'saved',
				op,
				params: { version: 'body-model/1', configRevision: 'superseded', choices: {} }
			}
		],
		edges: [],
		outputs: { result: { node: 'saved', port } }
	};
	expect(createArchitectureStudyEvaluator().evaluateGraph(doc, { seed: 1 })).toMatchObject({
		ok: false,
		code: 'config-revision-mismatch',
		nodeId: 'saved'
	});
});
