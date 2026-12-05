import { describe, expect, test } from 'bun:test';
import { readStudySpecimen, studySpecimens } from './index';
import { prepareSpecimen } from './run';
import { setNodeParameter } from '../study-graph';

describe('study specimens', () => {
	test('registry answers known ids only', () => {
		expect(readStudySpecimen('th-14')?.id).toBe('th-14');
		expect(readStudySpecimen('th-26')?.id).toBe('th-26');
		expect(readStudySpecimen('th-99')).toBeUndefined();
		expect(readStudySpecimen(null)).toBeUndefined();
	});

	for (const specimen of studySpecimens)
		test(`${specimen.id} runs its stair through gravity with every load routed`, () => {
			const prepared = prepareSpecimen(specimen);
			const outcome = prepared.evaluate(prepared.doc);
			if (!outcome.ok) throw new Error(outcome.message);
			const run = outcome.value;
			expect(run.gravity.status).toBe('routed');
			expect(run.gravity.unsupported).toEqual([]);
			expect(run.gravity.balanced).toBe(true);
			expect(run.stair.parts.map(({ slot }) => slot)).toContain('stairs');
			expect(run.loadGraph.joints.length).toBeGreaterThan(run.graph.joints.length);
			console.log(
				specimen.id,
				run.route.map((p) => p.map((v) => +v.toFixed(2)).join(',')).join(' | ')
			);
		});

	test('th-26 switches its plinth and rail live', () => {
		const prepared = prepareSpecimen(studySpecimens[1]);
		const bare = setNodeParameter(
			setNodeParameter(prepared.doc, 'external-stair', 'plinth', false),
			'external-stair',
			'rail',
			false
		);
		const outcome = prepared.evaluate(bare);
		if (!outcome.ok) throw new Error(outcome.message);
		expect(outcome.value.stair.parts.map(({ slot }) => slot)).toEqual(['stairs']);
		expect(outcome.value.gravity.status).toBe('routed');
	});
});
