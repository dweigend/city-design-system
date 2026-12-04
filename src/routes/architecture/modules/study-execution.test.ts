import { expect, test } from 'bun:test';
import { defaultPlanGrid, defaults } from '../../../config/module-study';
import { createExample } from './example';
import { projectStudy, readStudyGeometry } from './projection';
import { readCanonicalOccupied, runOccupiedStudy } from './study-execution';
import { createStudyDoc, type StudyParameters } from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';

const parameters = {
	storeys: defaults.defaultStoreys,
	steps: defaults.defaultGrowthSteps,
	suggestions: true,
	system: 'stack'
};
const plan = { revision: defaultPlanGrid, value: createStudyPlan(defaultPlanGrid) };

test.each([
	{ ...parameters, lattice: 'box', suggestions: false, system: 'frame' },
	{ ...parameters, lattice: 'box', steps: 4 },
	{ ...parameters, lattice: 'octet', system: 'frame' }
] satisfies StudyParameters[])(
	'canonical $lattice / $system / $steps matches the evaluated occupancy, placements and projection',
	(settings) => {
		const { lattice, steps } = settings;
		const runner = createStudyRunner();
		const doc = createStudyDoc(settings);
		const addressed = runner.readSite(doc, plan);
		if (!addressed.ok) throw new Error(addressed.message);
		const site = readStudySite(addressed.value, plan.value, lattice);
		const state = steps ? { occupancy: new Map(), placed: [], counter: 1 } : createExample(site);
		const { occupancy, placed } = state;
		const edits = new Map();
		const bindings = {
			plan,
			edits: { revision: runner.readRevision(edits), value: edits },
			occupancy: { revision: runner.readRevision(occupancy), value: occupancy },
			placed: { revision: runner.readRevision(placed), value: placed }
		};
		const view = { ...settings, guide: true, generated: steps > 0 };
		const occupied = readCanonicalOccupied(addressed.value, occupancy, edits, steps);
		if (!occupied) throw new Error('Expected canonical occupancy');
		const fitted = runOccupiedStudy(occupied, placed, view);
		const geometry = readStudyGeometry(site, fitted.occupancy, fitted.bodies);
		const evaluated = runner.readRun(doc, bindings);
		if (!evaluated.ok) throw new Error(evaluated.message);
		expect(fitted.occupancy).toEqual(evaluated.value.occupancy);
		expect(fitted.placed).toEqual(evaluated.value.placed);
		expect(
			projectStudy(site, { ...state, occupancy: fitted.occupancy }, view, fitted, geometry)
		).toEqual(
			projectStudy(site, { ...state, occupancy: evaluated.value.occupancy }, view, evaluated.value)
		);
	}
);
