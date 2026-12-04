import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { createExample } from './example';
import { projectStudy } from './projection';
import { opNodeId, readStudyDiagnostic } from './study-editor';
import { createStudyDoc, type StudyParameters } from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';

const parameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: 4,
	steps: 0,
	suggestions: true,
	system: 'stack'
};
const canonical = createStudyDoc(parameters);
const plan = { revision: defaultPlanGrid, value: createStudyPlan(defaultPlanGrid) };

function rewire(doc: GraphDoc, output: string, node: string, port: string): GraphDoc {
	return { ...doc, outputs: { ...doc.outputs, [output]: { node, port } } };
}

/** What the page does: the live graph, or the canonical wiring while the live graph fails. */
function readStudy(doc: GraphDoc) {
	const runner = createStudyRunner();
	const liveSite = runner.readSite(doc, plan);
	const addressed = liveSite.ok ? liveSite : runner.readSite(canonical, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = readStudySite(addressed.value, plan.value, parameters.lattice);
	const state = createExample(site);
	const bindings = {
		plan,
		edits: { revision: 'no-edits', value: new Map() },
		occupancy: { revision: runner.readRevision(state.occupancy), value: state.occupancy },
		placed: { revision: runner.readRevision(state.placed), value: state.placed }
	};
	const liveRun = runner.readRun(doc, bindings);
	const run = liveRun.ok ? liveRun : runner.readRun(canonical, bindings);
	const view = { system: parameters.system, suggestions: true, guide: false };
	return {
		liveSite,
		liveRun,
		draw: () => projectStudy(site, state, view, run.ok ? run.value : undefined)
	};
}

test('a study output wired to a port of another kind is declared and the canonical run draws', () => {
	const study = readStudy(rewire(canonical, 'connections', 'gravity', 'gravity'));
	expect(study.liveSite.ok).toBe(true);
	expect(study.liveRun).toMatchObject({
		ok: false,
		code: 'output-kind-mismatch',
		nodeId: 'gravity',
		port: 'gravity',
		outputName: 'connections'
	});
	if (!study.liveRun.ok)
		expect(readStudyDiagnostic(study.liveRun)).toMatchObject({
			nodeId: opNodeId('gravity'),
			port: 'gravity'
		});
	expect(study.draw).not.toThrow();
	expect(study.draw()).toEqual(readStudy(canonical).draw());
});

test('a site output wired to a port of another kind is declared before any evaluation', () => {
	const study = readStudy(rewire(canonical, 'site', 'bear', 'layout'));
	expect(study.liveSite).toMatchObject({
		ok: false,
		code: 'output-kind-mismatch',
		nodeId: 'bear',
		port: 'layout',
		outputName: 'site'
	});
	expect(study.liveRun).toMatchObject({ ok: false, code: 'output-kind-mismatch' });
	expect(study.draw).not.toThrow();
});

test('every study output wired to another kind falls back without throwing', () => {
	for (const output of ['layout', 'graph', 'loads', 'gravity']) {
		const study = readStudy(rewire(canonical, output, 'connect', 'connections'));
		expect(study.liveRun).toMatchObject({ ok: false, outputName: output });
		expect(study.draw).not.toThrow();
	}
});
