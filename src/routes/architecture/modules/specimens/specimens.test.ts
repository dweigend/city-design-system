import { describe, expect, test } from 'bun:test';
import { readStudySpecimen, studySpecimens } from './index';
import { prepareSpecimen } from './run';
import { readSpecimenMassing } from './specimen';
import { setNodeParameter } from '../study-graph';

describe('study specimens', () => {
	test('registry answers known ids only', () => {
		expect(readStudySpecimen('th-14')?.id).toBe('th-14');
		expect(readStudySpecimen('th-26')?.id).toBe('th-26');
		expect(readStudySpecimen('th-24')?.id).toBe('th-24');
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
			expect(run.stair?.parts.map(({ slot }) => slot)).toContain('stairs');
			expect(run.loadGraph?.joints.length).toBeGreaterThan(run.graph.joints.length);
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
		expect(outcome.value.stair?.parts.map(({ slot }) => slot)).toEqual(['stairs']);
		expect(outcome.value.gravity.status).toBe('routed');
	});
	test('a stairless specimen runs the shared projection pipeline without a dummy stair', () => {
		const prepared = prepareSpecimen({ ...studySpecimens[1], stair: undefined });
		expect(prepared.doc.nodes.some(({ op }) => op === 'external-stair')).toBe(false);
		const outcome = prepared.evaluate(prepared.doc);
		if (!outcome.ok) throw new Error(outcome.message);
		expect(outcome.value.site.space.cells.length).toBeGreaterThan(0);
		expect(outcome.value.graph.joints.length).toBeGreaterThan(0);
		expect(outcome.value.gravity.status).toBe('routed');
		expect(outcome.value.stair).toBeUndefined();
		expect(outcome.value.route).toBeUndefined();
	});

	test('th-24 shortens its cantilever without changing the bearing port', () => {
		const specimen = readStudySpecimen('th-24');
		if (!specimen) throw new Error('Expected the core specimen');
		const { doc, evaluate, site } = prepareSpecimen(specimen);
		const smaller = readSpecimenMassing(site, specimen, true).coreDock;
		const full = evaluate(doc);
		const compact = evaluate(setNodeParameter(doc, 'core-dock', 'docks', smaller?.docks));
		if (!full.ok || !compact.ok) throw new Error('Expected both test-house reaches to render');
		expect(compact.value.occupancy.size).toBeLessThan(full.value.occupancy.size);
		expect(compact.value.docks?.map(({ core }) => [core.owner, core.socket])).toEqual(
			full.value.docks?.map(({ core }) => [core.owner, core.socket])
		);
		expect(compact.value.gravity).toMatchObject({
			status: 'routed',
			unsupported: [],
			rejectedTransfers: []
		});
	});

	test('imported graphs must bind every output required by a specimen view', () => {
		const { doc, evaluate } = prepareSpecimen(studySpecimens[0]);
		for (const name of [
			'site',
			'occupancy',
			'placed',
			'connections',
			'foundations',
			'layout',
			'graph',
			'loads',
			'gravity',
			'stair',
			'route',
			'loadGraph'
		]) {
			const outputs = { ...doc.outputs };
			delete outputs[name];
			expect(evaluate({ ...doc, outputs })).toMatchObject({
				ok: false,
				code: 'invalid-document',
				outputName: name
			});
		}
		expect(
			evaluate({ ...doc, outputs: { ...doc.outputs, layout: doc.outputs.gravity } })
		).toMatchObject({
			ok: false,
			code: 'output-kind-mismatch',
			outputName: 'layout'
		});
		expect(evaluate(doc).ok).toBe(true);
	});

	test('moving a specimen graph node preserves the evaluated run and site references', () => {
		const { doc, evaluate } = prepareSpecimen(studySpecimens[0]);
		const before = evaluate(doc);
		expect(before.ok).toBe(true);
		const moved = {
			...doc,
			nodes: doc.nodes.map((node, index) =>
				index === 0 ? { ...node, position: { x: 42, y: 84 } } : node
			)
		};
		const after = evaluate(moved);
		expect(after.ok).toBe(true);
		if (before.ok && after.ok) {
			expect(after.value).toBe(before.value);
			expect(after.value.site).toBe(before.value.site);
		}
	});
});
