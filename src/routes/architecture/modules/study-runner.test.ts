import { expect, test } from 'bun:test';
import { encodeGraphDoc, readGraphDoc, type GraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
import { createArchitecturePipelineDoc } from '../../../lib/world/architecture-graph';
import { createExample } from './example';
import { projectStudy } from './projection';
import { opNodeId, readStudyDiagnostic } from './study-editor';
import {
	createStudyDoc,
	normalizeStudyDoc,
	readNodeParameters,
	readStudyParameters,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite, studySizing } from './study-site';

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
function readStudy(doc: GraphDoc, fallback = canonical, { growth = false } = {}) {
	const runner = createStudyRunner();
	const liveSite = runner.readSite(doc, plan);
	const addressed = liveSite.ok ? liveSite : runner.readSite(fallback, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = readStudySite(addressed.value, plan.value, parameters.lattice);
	const state = growth ? { occupancy: new Map(), placed: [], counter: 1 } : createExample(site);
	const bindings = {
		plan,
		edits: { revision: 'no-edits', value: new Map() },
		occupancy: { revision: runner.readRevision(state.occupancy), value: state.occupancy },
		placed: { revision: runner.readRevision(state.placed), value: state.placed }
	};
	const liveRun = runner.readRun(doc, bindings);
	const run = liveRun.ok ? liveRun : runner.readRun(fallback, bindings);
	const view = { system: parameters.system, suggestions: true, guide: false, generated: growth };
	return {
		liveSite,
		liveRun,
		run,
		draw: () => {
			if (!run.ok) return projectStudy(site, state, view);
			const { occupancy, placed } = run.value;
			return projectStudy(site, { ...state, occupancy, placed }, view, run.value);
		}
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

test('normalizing an import preserves a foundation output wired to occupancy', () => {
	const doc = normalizeStudyDoc(rewire(canonical, 'foundations', 'occupied-site', 'occupancy'));
	const { liveRun } = readStudy(doc);
	expect(liveRun.ok).toBe(false);
	if (liveRun.ok) return;
	expect(liveRun).toMatchObject({
		ok: false,
		code: 'output-kind-mismatch',
		outputName: 'foundations',
		nodeId: 'occupied-site',
		port: 'occupancy'
	});
});

test('every study output wired to another kind falls back without throwing', () => {
	for (const output of ['layout', 'graph', 'loads', 'gravity']) {
		const study = readStudy(rewire(canonical, output, 'connect', 'connections'));
		expect(study.liveRun).toMatchObject({ ok: false, outputName: output });
		expect(study.draw).not.toThrow();
	}
});

test('placed output must carry connection specs before the connection tool reads it', () => {
	const study = readStudy(rewire(canonical, 'placed', 'grow-along-axis', 'occupancy'));
	expect(study.liveRun).toMatchObject({
		ok: false,
		code: 'output-kind-mismatch',
		outputName: 'placed',
		nodeId: 'grow-along-axis',
		port: 'occupancy'
	});
	expect(study.run.ok && Array.isArray(study.run.value.placed)).toBe(true);
	expect(study.draw()).toEqual(readStudy(canonical).draw());
});

test('a growth graph missing the occupancy output falls back to matching drawn cells and loads', () => {
	const grown = createStudyDoc({ ...parameters, steps: 4 });
	const outputs = { ...grown.outputs };
	delete outputs.occupancy;
	const study = readStudy({ ...grown, outputs }, grown, { growth: true });
	expect(study.liveRun).toMatchObject({
		ok: false,
		code: 'invalid-document',
		outputName: 'occupancy'
	});
	const fallback = readStudy(grown, grown, { growth: true });
	if (!study.run.ok || !fallback.run.ok) throw new Error('Expected the canonical growth run');
	expect(study.run.value.occupancy.size).toBeGreaterThan(0);
	expect(study.run.value.gravity.appliedKN).toBeGreaterThan(0);
	expect(study.run.value.occupancy).toEqual(fallback.run.value.occupancy);
	expect(study.draw()).toEqual(fallback.draw());
});

test('steps just above the supported range are declined by the graph and use the sidebar fallback', () => {
	const doc = createStudyDoc({ ...parameters, steps: 33 });
	const shown = readStudyParameters(doc, parameters, {
		lattices: [defaultLattice],
		systems: ['stack']
	});
	expect(shown.steps).toBe(defaults.defaultGrowthSteps);
	const node = doc.nodes.find(({ op }) => op === 'grow-along-axis');
	if (!node) throw new Error('Expected the growth node');
	expect(readNodeParameters(node, { lattice: [], system: [] })).toMatchObject([
		{ id: 'steps', value: defaults.defaultGrowthSteps, max: 32 },
		{ id: 'branchStoreys' }
	]);
	const study = readStudy(doc, createStudyDoc(shown));
	expect(study.liveRun).toMatchObject({
		ok: false,
		code: 'invalid-growth',
		nodeId: 'grow-along-axis'
	});
	expect(study.draw()).toEqual(readStudy(canonical).draw());
});

test('an imported legacy graph uses direct occupancy and can raise its address space to 30 storeys', () => {
	const doc = createArchitecturePipelineDoc({
		addressSpace: {
			lattice: defaultLattice,
			sizing: { datumZ: studySizing.datumZ, levelHeightM: studySizing.levelHeightM }
		},
		system: parameters.system,
		suggestions: parameters.suggestions
	});
	const parsed = readGraphDoc(JSON.parse(encodeGraphDoc(doc)));
	if (!parsed.ok) throw new Error(parsed.message);
	const normalized = normalizeStudyDoc(parsed.value);
	expect(normalized.nodes.find(({ op }) => op === 'address-space')?.params).toMatchObject({
		sizing: { maxLevels: defaults.maxStoreys }
	});
	const tall = setStudyParameter(parsed.value, 'storeys', 30);
	const study = readStudy(tall);
	if (!study.liveSite.ok) throw new Error(study.liveSite.message);
	expect(study.liveSite.value.columns.every(({ levels }) => levels === 30)).toBe(true);
	expect(study.liveRun.ok && study.liveRun.value.occupancy.size).toBeGreaterThan(0);
});
