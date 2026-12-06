import { readAddressedStudy } from '../../../lib/world/architecture-studies';
import { graphDefaults } from '$lib/world/architecture-graph';
import { expect, test } from 'bun:test';
import { defaults } from '../../../config/module-study';
import { required } from '../../../lib/core/invariant';
import { addressSpaceOp, growAlongAxisOp } from '../../../lib/world/architecture-graph';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { encodeGraphDoc } from '../../../lib/core/dataflow';
import { createStudyDoc, readStudyParameters, setStudyParameter } from './study-graph';
import { clampStudyStoreys, readStoreyCap, type StoreyCap } from './study-height';
import { createExample } from './example';
import { projectStudy, readStudy, readStudyGeometry } from './projection';
import { readStudyFocus } from './study-camera';
import { createStudyRunner } from '../../../lib/world/architecture-studies';
import { createSite, createStudyPlan, studySizing } from './study-site';

const cells = (grid: string, lattice: 'bcc' | 'box', storeys: number, basement = false) => {
	const addressed = addressSpaceOp.run(createStudyPlan(grid), {
		lattice,
		sizing: studySizing,
		storeys,
		basement
	});
	if (!addressed.ok) throw new Error(addressed.message);
	return addressed.value.space.cells.length;
};
const settings = {
	lattice: 'box' as const,
	storeys: 32,
	steps: 32,
	system: 'frame',
	suggestions: true
};
const choices = { lattices: ['box', 'bcc'], systems: ['frame'] };
const capOn =
	(grid: string): StoreyCap =>
	(lattice, basement) =>
		readStoreyCap(createStudyPlan(grid), lattice as 'box' | 'bcc', basement);
const addressParams = (doc: GraphDoc) =>
	required(
		doc.nodes.find(({ op }) => op === 'address-space'),
		'address node'
	).params as Record<string, unknown>;

test('Hex × BCC never builds more cells than the study budget, even at 32 storeys', () => {
	const cap = readStoreyCap(createStudyPlan('hex'), 'bcc');
	expect(cap).toBeLessThan(graphDefaults.maxStoreys);
	expect(cap).toBeGreaterThanOrEqual(graphDefaults.defaultStoreys);
	expect(cells('hex', 'bcc', cap)).toBeLessThanOrEqual(defaults.maxAddressCells);
	expect(cells('hex', 'bcc', cap + 1)).toBeGreaterThan(defaults.maxAddressCells);
	// The box lattice stays under the budget at full height.
	expect(readStoreyCap(createStudyPlan('frontage-strip'), 'box')).toBe(graphDefaults.maxStoreys);
}, 120_000);

test('the basement takes its cells from the budget first (Organic × BCC)', () => {
	const plan = createStudyPlan('organic');
	const above = readStoreyCap(plan, 'bcc');
	const withBasement = readStoreyCap(plan, 'bcc', true);
	expect(withBasement).toBe(above - 1);
	expect(cells('organic', 'bcc', withBasement, true)).toBeLessThanOrEqual(defaults.maxAddressCells);
	expect(cells('organic', 'bcc', withBasement + 1, true)).toBeGreaterThan(defaults.maxAddressCells);
}, 120_000);

test('a lattice switch clamps the one document the slider, graph and export read', () => {
	const tall = createStudyDoc(settings);
	const switched = clampStudyStoreys(setStudyParameter(tall, 'lattice', 'bcc'), capOn('hex'));
	const cap = readStoreyCap(createStudyPlan('hex'), 'bcc');
	expect(addressParams(switched).storeys).toBe(cap);
	expect(readStudyParameters(switched, settings, choices).storeys).toBe(cap);
	expect(encodeGraphDoc(switched)).toContain(`"storeys":${cap}`);
	// Growth keeps its own steps; the address space bounds it.
	expect(readStudyParameters(switched, settings, choices).steps).toBe(32);
	// A cheap lattice keeps the full height, and an unchanged document stays the same object.
	expect(clampStudyStoreys(tall, capOn('hex'))).toBe(tall);
});

test('an imported sizing height is clamped like a storeys parameter', () => {
	const doc = setStudyParameter(createStudyDoc(settings), 'lattice', 'bcc');
	const params = { ...addressParams(doc) };
	delete params.storeys;
	const sized = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'address-space'
				? { ...node, params: { ...params, sizing: { ...studySizing, storeys: 32 } } }
				: node
		)
	};
	const cap = readStoreyCap(createStudyPlan('hex'), 'bcc');
	const clamped = clampStudyStoreys(sized, capOn('hex'));
	expect(addressParams(clamped).storeys).toBe(cap);
	expect(readStudyParameters(clamped, settings, choices).storeys).toBe(cap);
});

test('the camera frames bodies, lattice cells and plinth, not the carrier plot (#221, #271)', () => {
	const site = createSite('hex', 'box');
	const [first, second] = site.space.cells;
	const { occupancy, bodies, foundations } = readAddressedStudy(
		site,
		{
			occupancy: new Map([
				[first.id, 'm1'],
				[second.id, 'm1']
			]),
			placed: []
		},
		settings
	);
	const geometry = readStudyGeometry(site, { occupancy, bodies, foundations });
	const focus = required(readStudyFocus(site, geometry), 'focus');
	const plot = site.parcels.flatMap(({ corners }) => corners.map(({ position }) => position[0]));
	const plotWidth = Math.max(...plot) - Math.min(...plot);
	expect(focus.max[0] - focus.min[0]).toBeLessThan(plotWidth / 2);
	const drawn = [
		...geometry.bodies.flatMap(({ patches }) => patches.flatMap(({ inset }) => inset)),
		...geometry.growth.flatMap((patches) => patches.flatMap(({ inset }) => inset))
	];
	expect(drawn.length).toBeGreaterThan(0);
	for (const [x, y, z] of drawn) {
		expect(x).toBeGreaterThan(focus.min[0]);
		expect(x).toBeLessThan(focus.max[0]);
		expect(y).toBeGreaterThan(focus.min[1]);
		expect(y).toBeLessThan(focus.max[1]);
		expect(z).toBeLessThan(focus.max[2]);
	}
	expect(focus.min[2]).toBeLessThan(site.lattice.datumZ);
	expect(
		readStudyFocus(
			site,
			readStudyGeometry(site, { occupancy: new Map(), bodies: [], foundations: [] })
		)
	).toBeUndefined();
});

test('storey beams on a flat shaft are hairlines; the roof rim stays primary (FORM-6, MAT-6)', () => {
	const runner = createStudyRunner();
	const plan = { revision: 'frontage', value: createStudyPlan('frontage-strip') };
	const doc = createStudyDoc({
		lattice: 'box',
		storeys: 8,
		steps: 8,
		system: 'frame',
		suggestions: true
	});
	const run = runner.readRun(doc, {
		plan,
		occupancy: { revision: 'empty', value: new Map() },
		edits: { revision: 'none', value: new Map() },
		placed: { revision: 'none', value: [] }
	});
	if (!run.ok) throw new Error(run.message);
	const { graph } = run.value;
	const z = new Map(graph.joints.map(({ id, position }) => [id, position[2]]));
	const level = (height: number) =>
		graph.members.filter(({ from, to }) => z.get(from) === height && z.get(to) === height);
	// Above the five-storey base only the shaft stands: its storey lines are seams.
	for (const height of [18, 21]) {
		expect(level(height).length).toBeGreaterThan(0);
		expect(level(height).filter((member) => member.primary)).toEqual([]);
	}
	expect(level(24).some((member) => member.primary)).toBe(true);
});

test('a load joint split into FCC face fragments shows one collar, not a dashed seam (FORM-5)', () => {
	const site = createSite('frontage-strip', 'fcc');
	const state = createExample(site);
	const view = { system: 'frame', suggestions: true, guide: false } as const;
	const loads = readStudy(site, readAddressedStudy(site, state, view), view).connections.filter(
		({ fit }) => fit.role === 'load'
	);
	const joints = new Set(
		loads.map(({ spec }) =>
			spec.ends
				.map(({ module }) => module)
				.sort()
				.join()
		)
	);
	expect(loads.length).toBeGreaterThan(joints.size);
	const collars = (connecting: boolean) =>
		projectStudy(site, readAddressedStudy(site, state, view), { ...view, connecting }).filter(
			({ id }) => id.startsWith('collar/')
		);
	const passages = readStudy(site, readAddressedStudy(site, state, view), view).connections.filter(
		({ spec, fit }) => spec.source === 'suggested' && fit.role !== 'load'
	);
	expect(passages.length).toBeGreaterThan(0);
	// One collar per load joint in both tools; the connect tool adds the passage offers.
	expect(collars(false).length).toBe(joints.size);
	expect(collars(true).length).toBe(joints.size + passages.length);
});

test('a memoized address space keeps the shared rights the tower grows under (#220)', () => {
	const plan = createStudyPlan('frontage-strip');
	const sizing = { lattice: 'box', sizing: studySizing, storeys: 30 } as const;
	const addressed = addressSpaceOp.run(plan, sizing);
	if (!addressed.ok) throw new Error(addressed.message);
	const grow = (site: typeof addressed.value) => {
		const grown = growAlongAxisOp.run(
			{ site, occupancy: new Map() },
			{ steps: 30, branchStoreys: graphDefaults.growthBranchStoreys }
		);
		if (!grown.ok) throw new Error(grown.message);
		return { cells: grown.value.size, owners: new Set(grown.value.values()).size };
	};
	const memoized = addressSpaceOp.checkpoint.memoize(addressed.value)();
	expect(memoized.rights).toEqual(addressed.value.rights);
	expect(grow(memoized)).toEqual(grow(addressed.value));
});
