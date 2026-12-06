import { graphDefaults } from '$lib/world/architecture-graph';
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';
import { encodeGraphDoc, readGraphDoc } from '../../../lib/core/dataflow';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { type BodyModelGeometry } from '../../../lib/world/architecture-graph';
import { createExample, readStudyPreset } from './example';
import { projectStudy, projectStudyAttachments, readStudyGeometry } from './projection';
import { applyStudyChange, edgeId, opNodeId, readStudyDiagnostic } from './study-editor';
import {
	createStudyRunner,
	readCanonicalOccupied,
	readAddressedStudy,
	readOccupiedStudy
} from '../../../lib/world/architecture-studies';
import {
	createStudyDoc,
	normalizeStudyDoc,
	readNodeParameters,
	readStudyParameters,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { studyInputs } from './study-model.svelte';
import { createSite, createStudyPlan, readStudySite } from './study-site';
import { canonical, parameters, plan, readStudy, studyBindings } from './study-test-fixture';

// Load a separate, compiled copy of ModuleStudy so Bun exercises its Svelte state.
Bun.plugin({
	name: 'study runes',
	setup(build) {
		build.onLoad({ filter: /study-model\.svelte\.ts\?runes$/ }, ({ path }) => {
			const filename = path.slice(0, -'?runes'.length);
			const source = new Bun.Transpiler({ loader: 'ts' }).transformSync(
				readFileSync(filename, 'utf8')
			);
			return { contents: compileModule(source, { filename }).js.code, loader: 'js' };
		});
	}
});

function importStudyModel(): Promise<typeof import('./study-model.svelte')> {
	const path = './study-model.svelte.ts?runes';
	return import(path) as Promise<typeof import('./study-model.svelte')>;
}

const kinds = new Map(studyInputs.map(({ id, kind }) => [id, kind]));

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
	expect(shown.steps).toBe(graphDefaults.defaultGrowthSteps);
	const node = doc.nodes.find(({ op }) => op === 'grow-along-axis');
	if (!node) throw new Error('Expected the growth node');
	expect(readNodeParameters(node, { lattice: [], system: [] })).toMatchObject([
		{ id: 'steps', value: graphDefaults.defaultGrowthSteps, max: 32 },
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
		readOccupiedStudy(occupied, [], stackView).foundations
	);
	const first = readOccupiedStudy(occupied, [], { system: 'frame', suggestions: false });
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

	const second = readOccupiedStudy(occupied, [], stackView);
	expect(second.occupancy).toEqual(seed);
	expect(second.bodies).toHaveLength(2);
	expect(second.bodies).toBe(first.bodies);
	expect(second.foundations).toEqual(expectedFoundations);
});

test.each([
	{ ...parameters, lattice: 'box', steps: 4 },
	{ ...parameters, lattice: 'octet', suggestions: false, system: 'frame' }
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
		const bindings = studyBindings(runner, state);
		const view = { ...settings, guide: true, generated: steps > 0 };
		const occupied = readCanonicalOccupied(
			addressed.value,
			occupancy,
			bindings.edits.value,
			steps,
			preset?.bodies
		);
		if (!occupied) throw new Error('Expected canonical occupancy');
		const fitted = readOccupiedStudy(occupied, placed, view);
		const geometry = readStudyGeometry(site, fitted);
		const evaluated = runner.readRun(doc, bindings);
		if (!evaluated.ok) throw new Error(evaluated.message);
		expect([...fitted.occupancy]).toEqual([...evaluated.value.occupancy]);
		expect(fitted.placed).toEqual(evaluated.value.placed);
		expect(projectStudy(site, fitted, view, geometry)).toEqual(
			projectStudy(site, evaluated.value, view)
		);
	}
);

function setup() {
	const runner = createStudyRunner();
	const addressed = runner.readSite(canonical, plan);
	if (!addressed.ok) throw new Error(addressed.message);
	const site = readStudySite(addressed.value, plan.value, parameters.lattice);
	const state = createExample(site);
	return { runner, site, state, bindings: studyBindings(runner, state) };
}

test('the graph run draws the same study as the direct operations', () => {
	const { runner, site, state, bindings } = setup();
	expect(site.space.cells.map(({ id }) => id)).toEqual(
		createSite(defaultPlanGrid, defaultLattice).space.cells.map(({ id }) => id)
	);
	for (const system of ['stack', 'frame']) {
		const doc = setStudyParameter(createStudyDoc(parameters), 'system', system);
		const run = runner.readRun(doc, bindings);
		if (!run.ok) throw new Error(run.message);
		const view = { system, suggestions: true, guide: false };
		expect(projectStudy(site, run.value, view)).toEqual(
			projectStudy(site, readAddressedStudy(site, state, view), view)
		);
	}
});

test('a moved node keeps the cached run', () => {
	const { runner, bindings } = setup();
	const doc = createStudyDoc(parameters);
	const moved = applyStudyChange(
		doc,
		{ kind: 'move', nodeId: opNodeId('bear'), position: { x: 12, y: 34 } },
		kinds
	);
	expect(runner.readRun(moved, bindings)).toBe(runner.readRun(doc, bindings));
});

test('importing four storeys preserves its two saved growth steps', async () => {
	const { ModuleStudy } = await importStudyModel();
	const study = new ModuleStudy();
	study.setStoreys(2);
	study.setGrowth(true);
	expect(study.parameters).toMatchObject({ storeys: 2, steps: 2 });
	const saved = createStudyDoc({ ...study.parameters, storeys: 4 });
	const imported = readGraphDoc(JSON.parse(encodeGraphDoc(saved)));
	if (!imported.ok) throw new Error(imported.message);
	const restored = normalizeStudyDoc(imported.value);
	expect(study.isValid(restored)).toBe(true);
	study.setDoc(restored);
	expect(study.parameters).toMatchObject({ storeys: 4, steps: 2 });
	study.setStoreys(3);
	expect(study.parameters).toMatchObject({ storeys: 3, steps: 3 });
});

test.each(['manual', 'generated'])(
	'moving an operation keeps the %s run, site and projection geometry',
	async (mode) => {
		const { ModuleStudy } = await importStudyModel();
		const study = new ModuleStudy();
		if (mode === 'generated') study.generateHouse('15');
		const { doc, run, site, geometry } = study;
		expect(run).toBeDefined();
		const moved = applyStudyChange(
			doc,
			{ kind: 'move', nodeId: opNodeId('bear'), position: { x: 12, y: 34 } },
			kinds
		);
		expect(moved).not.toBe(doc);
		study.setDoc(moved);
		expect(study.doc).toBe(moved);
		expect(study.run).toBe(run);
		expect(study.site).toBe(site);
		expect(study.geometry).toBe(geometry);
	}
);

test('a cut wire is a declared missing input on its port, and rewiring restores the run', () => {
	const { runner, bindings } = setup();
	const doc = createStudyDoc(parameters);
	const cut = applyStudyChange(doc, { kind: 'disconnect', edgeId: edgeId('member-graph') }, kinds);
	const failed = runner.readRun(cut, bindings);
	expect(failed.ok).toBe(false);
	if (failed.ok) return;
	expect(readStudyDiagnostic(failed)).toMatchObject({
		code: 'missing-input',
		nodeId: opNodeId('gravity'),
		port: 'graph'
	});
	const rewired = applyStudyChange(
		cut,
		{
			kind: 'connect',
			from: { node: opNodeId('bear'), port: 'graph' },
			to: { node: opNodeId('gravity'), port: 'graph' }
		},
		kinds
	);
	expect(runner.readRun(rewired, bindings).ok).toBe(true);
});

test('an imported wire between different kinds is reported on that wire', () => {
	const { runner, bindings } = setup();
	const original = canonical;
	const doc = {
		...original,
		edges: original.edges.map((edge) =>
			edge.to.node === 'gravity' && edge.to.port === 'graph'
				? { ...edge, from: { node: 'bear', port: 'loads' } }
				: edge
		)
	};
	const failed = runner.readRun(doc, bindings);
	expect(!failed.ok && readStudyDiagnostic(failed)).toMatchObject({ code: 'port-type-mismatch' });
	expect(!failed.ok && readStudyDiagnostic(failed).edgeId).toStartWith('edge:');
});

test('the stage projects graph attachments beyond the module bodies', () => {
	type Face = BodyModelGeometry['faces'][number];
	const face = (role: Face['role'], slot: Face['slot']): Face => ({
		id: { body: 'b', face: role },
		slot,
		role,
		parent: 'b',
		frame: 'world',
		source: { body: 'b', face: role },
		opening: null,
		outerM: [
			[0, 0, 0],
			[1, 0, 0],
			[1, 1, 0]
		] as const,
		holesM: []
	});
	const geometry: BodyModelGeometry = {
		slots: ['module', 'shell'],
		faces: [face('exterior', 'module'), face('shell', 'shell')],
		ports: [],
		cutPorts: [],
		openings: [],
		datums: [],
		links: []
	};
	const drawn = projectStudyAttachments({ geometry });
	expect(drawn.map(({ id }) => id)).toEqual(['["b","shell"]']);
	expect(
		projectStudyAttachments({ geometry: { ...geometry, faces: [face('exterior', 'module')] } })
	).toEqual([]);
	expect(projectStudyAttachments({})).toEqual([]);
});
