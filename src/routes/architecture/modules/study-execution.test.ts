import { expect, test } from 'bun:test';
import { defaultPlanGrid, defaults } from '../../../config/module-study';
import { readStudyPreset } from './example';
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

test('the canonical addressing shortcut preserves the evaluated spatial site and cell order', () => {
	const input = { revision: 'hex', value: createStudyPlan('hex') };
	const doc = createStudyDoc({ ...parameters, lattice: 'hex-prism' });
	const direct = createStudyRunner().readSite(doc, input, doc);
	const evaluated = createStudyRunner().readSite(doc, input);
	if (!direct.ok || !evaluated.ok) throw new Error('Expected addressed sites');
	expect(direct.value.lattice).toStrictEqual(evaluated.value.lattice);
	expect(direct.value.space.cells).toStrictEqual(evaluated.value.space.cells);
});

test('a Frame result cannot change the reused occupancy or geometry of the next Stack run', () => {
	const runner = createStudyRunner();
	const site = runner.readSite(createStudyDoc({ ...parameters, lattice: 'box' }), plan);
	if (!site.ok) throw new Error(site.message);
	const [firstCell, secondCell] = site.value.space.cells;
	const seed = new Map([
		[firstCell.id, 'first'],
		[secondCell.id, 'second']
	]);
	const occupied = readCanonicalOccupied(site.value, seed, new Map(), parameters.steps);
	if (!occupied) throw new Error('Expected canonical occupancy');
	const stackView = { system: 'stack', suggestions: false } as const;
	const expectedFoundations = structuredClone(
		runOccupiedStudy(occupied, [], stackView).foundations
	);
	const first = runOccupiedStudy(occupied, [], { system: 'frame', suggestions: false });
	expect(first.occupancy.size).toBe(2);
	expect(first.bodies).toHaveLength(2);
	first.occupancy.clear();
	const patch = first.bodies[0].patches[0];
	expect(Reflect.deleteProperty(first.bodies, 0)).toBe(false);
	expect(Reflect.set(patch.inset[0], 0, 0)).toBe(false);
	const footing = first.foundations[0]?.shape;
	if (footing?.kind !== 'prism') throw new Error('Expected a foundation prism');
	expect(Reflect.set(footing.polygon[0], 0, footing.polygon[0][0] + 1)).toBe(true);
	Array.prototype.pop.call(first.foundations);

	const second = runOccupiedStudy(occupied, [], stackView);
	expect(second.occupancy).toEqual(seed);
	expect(second.bodies).toHaveLength(2);
	expect(second.bodies).toBe(first.bodies);
	expect(second.foundations).toEqual(expectedFoundations);
});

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
		const preset = steps ? undefined : readStudyPreset(site);
		const state = preset?.state ?? { occupancy: new Map(), placed: [], counter: 1 };
		const { occupancy, placed } = state;
		const edits = new Map();
		const bindings = {
			plan,
			edits: { revision: runner.readRevision(edits), value: edits },
			occupancy: { revision: runner.readRevision(occupancy), value: occupancy },
			placed: { revision: runner.readRevision(placed), value: placed }
		};
		const view = { ...settings, guide: true, generated: steps > 0 };
		const occupied = readCanonicalOccupied(
			addressed.value,
			occupancy,
			edits,
			steps,
			preset?.bodies
		);
		if (!occupied) throw new Error('Expected canonical occupancy');
		const fitted = runOccupiedStudy(occupied, placed, view);
		const geometry = readStudyGeometry(site, fitted.occupancy, fitted.bodies);
		const evaluated = runner.readRun(doc, bindings);
		if (!evaluated.ok) throw new Error(evaluated.message);
		expect([...fitted.occupancy]).toEqual([...evaluated.value.occupancy]);
		expect(fitted.placed).toEqual(evaluated.value.placed);
		expect(
			projectStudy(site, { ...state, occupancy: fitted.occupancy }, view, fitted, geometry)
		).toEqual(
			projectStudy(site, { ...state, occupancy: evaluated.value.occupancy }, view, evaluated.value)
		);
	}
);
