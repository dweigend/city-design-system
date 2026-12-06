import { encodeGraphDoc, readGraphDoc, type GraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { createExample } from './example';
import { projectStudy } from './projection';
import { createStudyDoc, type StudyParameters } from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';

export const parameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: 4,
	steps: 0,
	suggestions: true,
	system: 'stack'
};
export const canonical = createStudyDoc(parameters);
export const plan = { revision: defaultPlanGrid, value: createStudyPlan(defaultPlanGrid) };

export function roundTrip(doc: GraphDoc) {
	const read = readGraphDoc(JSON.parse(encodeGraphDoc(doc)));
	if (!read.ok) throw new Error(read.message);
	return read.value;
}

export function studyBindings(
	runner: ReturnType<typeof createStudyRunner>,
	{ occupancy, placed }: ReturnType<typeof createExample>,
	input = plan
) {
	const edits = new Map();
	const bind = <T extends object>(value: T) => ({ revision: runner.readRevision(value), value });
	return { plan: input, edits: bind(edits), occupancy: bind(occupancy), placed: bind(placed) };
}

/** What the page does: the live graph, or the canonical wiring while the live graph fails. */
export function readStudy(doc: GraphDoc, fallback = canonical, { growth = false } = {}) {
	const runner = createStudyRunner();
	const liveSite = runner.readSite(doc, plan);
	const addressed = liveSite.ok ? liveSite : runner.readSite(fallback, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = readStudySite(addressed.value, plan.value, parameters.lattice);
	const state = growth ? { occupancy: new Map(), placed: [], counter: 1 } : createExample(site);
	const bindings = studyBindings(runner, state);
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
