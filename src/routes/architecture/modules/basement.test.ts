import { expect, test } from 'bun:test';
import { encodeGraphDoc, readGraphDoc } from '../../../lib/core/dataflow';
import { scaled, sum, type Vec3 } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import type { Part } from '../../../lib/core/object';
import { readClusters, readLoopCenter, readNeighbors } from '../../../lib/domain/address-space';
import { readLevelMatch, readLatticeBay } from '../../../lib/domain/city-volume';
import {
	moduleInsetM,
	readFacing,
	type ModuleBody,
	type Occupancy
} from '../../../lib/domain/module-body';
import { addressSpaceOp, createOccupiedSite } from '../../../lib/world/architecture-graph';
import {
	createArchitectureStudyEvaluator,
	readArchitectureStudyGraph
} from '../../../lib/world/architecture-studies';
import {
	latticeChoices,
	planGridChoices,
	type ArchitectureSite
} from '../../../lib/world/architecture-site';
import { readUnsupportedModules } from '../../../lib/world/architecture-structure';
import { createExample } from './example';
import { clickModule } from './interaction';
import { pickStudy } from './pick';
import { projectStudy, readStudyGeometry, runStudy } from './projection';
import {
	createStudyDoc,
	normalizeStudyDoc,
	readStudyParameters,
	setStudyParameter
} from './study-graph';
import { createStudyPlan, readStudySite, studySizing } from './study-site';

const settings = {
	lattice: 'box',
	storeys: 3,
	steps: 0,
	system: 'frame',
	suggestions: false
} as const;

function fixture(
	grid: string,
	lattice: (typeof latticeChoices)[number],
	basement: boolean,
	storeys = settings.storeys as number
) {
	const plan = createStudyPlan(grid);
	const result = addressSpaceOp.run(plan, { sizing: studySizing, lattice, basement, storeys });
	if (!result.ok) throw new Error(`${grid} × ${lattice}: ${result.message}`);
	const site = readStudySite(result.value, plan, lattice);
	return { site, plan, seed: createExample(site) };
}

test.each(['box', 'octet', 'hex-prism'] as const)(
	'always emits a compact foundation on %s',
	(lattice) => {
		const { site, seed } = fixture('frontage-strip', lattice, false);
		const { foundations, occupancy } = createOccupiedSite({ site, occupancy: seed.occupancy });
		expect(occupancy).toEqual(seed.occupancy);
		expect(foundations.length).toBeGreaterThan(0);
		expect(
			foundations.every(
				({ slot, shape }) =>
					slot === 'foundation' &&
					shape.kind === 'prism' &&
					shape.top === site.lattice.datumZ &&
					shape.base < shape.top
			)
		).toBe(true);
	}
);

test('one addressed basement storey shares ownership and reciprocal faces and rests on pads', () => {
	const { site, seed } = fixture('hex', 'bcc', true);
	const { occupancy, foundations, structureSite } = createOccupiedSite({
		site,
		occupancy: seed.occupancy
	});
	const floor = site.lattice.datumZ - site.lattice.levelHeightM;
	const below = site.space.cells.filter(({ depth, id }) => depth > 0 && occupancy.has(id));
	expect(below.length).toBeGreaterThan(0);
	for (const { id, level, depth, faces } of below) {
		expect([level, depth]).toEqual([-1, 1]);
		const ceiling = faces.find(
			({ across }) => across !== null && site.space.cell(across)?.level === 0
		);
		if (!ceiling || ceiling.across === null) throw new Error('Expected the addressed ceiling');
		expect(occupancy.get(ceiling.across)).toBe(occupancy.get(id));
		expect(site.space.boundary(ceiling.across).find(({ across }) => across === id)?.id).toBe(
			ceiling.id
		);
		expect(
			structureSite.bodies.find(({ id: owner }) => owner === occupancy.get(id))?.cells
		).toContain(id);
	}
	expect(site.space.cells.every(({ level, depth }) => depth === Math.max(0, -level))).toBe(true);
	expect(foundations).toHaveLength(below.length);
	expect(
		foundations.every(
			({ shape }) => shape.kind === 'prism' && shape.top === floor && shape.base < floor
		)
	).toBe(true);
	const cleared = createOccupiedSite({
		site,
		occupancy: new Map(below.map(({ id }) => [id, 'stale']))
	});
	expect(cleared.occupancy.size).toBe(0);
	expect(cleared.foundations).toHaveLength(0);
});

function belowOf(site: ReturnType<typeof fixture>['site'], id: string) {
	const below = readNeighbors(site.space, id).find(
		(neighbor) => (site.space.cell(neighbor)?.depth ?? 0) > 0
	);
	return required(below, 'basement below the datum cell');
}

test('removing the middle basement and ground cell splits the two surviving modules', () => {
	const { site } = fixture('frontage-strip', 'box', true);
	const ground = site.space.cells.filter(({ level }) => level === 0);
	const trio = ground.flatMap(({ id: middle }) => {
		const neighbors = readNeighbors(site.space, middle).filter(
			(id) => site.space.cell(id)?.level === 0
		);
		return neighbors.flatMap((first) => {
			const last = neighbors.find(
				(next) => next !== first && !readNeighbors(site.space, first).includes(next)
			);
			return last ? [[first, middle, last] as const] : [];
		});
	})[0];
	if (!trio) throw new Error('Expected three adjacent ground cells in a row');
	const [first, middle, last] = trio;
	const { occupancy } = createOccupiedSite({
		site,
		occupancy: new Map(trio.map((id) => [id, 'm1']))
	});
	expect(occupancy.size).toBe(6);
	const room = belowOf(site, middle);
	const next = clickModule(
		site,
		{ selected: 'm1', state: { occupancy, placed: [], counter: 2 } },
		{
			kind: 'module',
			module: 'm1',
			cell: room,
			socket: 'basement wall'
		}
	).state.occupancy;
	expect(next.size).toBe(4);
	expect(next.has(middle) || next.has(room)).toBe(false);
	expect(next.get(first)).not.toBe(next.get(last));
	for (const owner of new Set(next.values())) {
		const owned = [...next].filter(([, name]) => name === owner).map(([id]) => id);
		expect(readClusters(site.space, () => true, owned)).toHaveLength(1);
	}
});

test.each([false, true])(
	'a raised Frame gets column footings and a raised Stack stays unsupported (basement %s)',
	(basement) => {
		const { site } = fixture('frontage-strip', 'box', basement, 32);
		const upper = required(
			site.space.cells.find(({ level }) => level === 1),
			'upper cell'
		);
		const { structureSite } = createOccupiedSite({ site, occupancy: new Map([[upper.id, 'm1']]) });
		const frame = runStudy(structureSite, { placed: [] }, settings);
		const pinned = frame.graph.joints.filter(({ support }) => support === 'pinned');
		expect(pinned.length).toBeGreaterThan(0);
		expect(frame.foundations).toHaveLength(pinned.length);
		expect(frame.gravity.reactedKN).toBeCloseTo(frame.gravity.appliedKN);
		for (const [x, y, z] of pinned.map(({ position }) => position)) {
			expect(
				frame.foundations.some(
					({ shape }) =>
						shape.kind === 'prism' &&
						shape.top === z &&
						readLoopCenter(shape.polygon.map(([px, py]) => [px, py, z] as const)).every(
							(coordinate, i) => Math.abs(coordinate - [x, y, z][i]) < 1e-8
						)
				)
			).toBe(true);
		}
		const stack = runStudy(structureSite, { placed: [] }, { ...settings, system: 'stack' });
		expect(stack.foundations).toEqual([]);
		expect(readUnsupportedModules(stack.layout, structureSite.occupancy, stack.gravity)).toEqual(
			new Set(['m1'])
		);
	}
);

test.each(['frame', 'stack'] as const)(
	'an occupied basement transfers the full %s reaction from grade to its floor',
	(system) => {
		const { site } = fixture('frontage-strip', 'box', true, 1);
		const ground = required(
			site.space.cells.find(({ level }) => level === 0),
			'ground cell'
		);
		const { structureSite } = createOccupiedSite({ site, occupancy: new Map([[ground.id, 'm1']]) });
		const { graph, gravity } = runStudy(structureSite, { placed: [] }, { ...settings, system });
		const positions = new Map(graph.joints.map(({ id, position }) => [id, position]));
		const { datumZ, levelHeightM } = site.lattice;
		const reactionAt = (z: number) =>
			gravity.reactions.reduce(
				(sumKN, { joint, forceKN }) => (positions.get(joint)?.[2] === z ? sumKN + forceKN : sumKN),
				0
			);
		expect(gravity.appliedKN).toBe(120);
		expect(reactionAt(datumZ)).toBe(0);
		expect(reactionAt(datumZ - levelHeightM)).toBeCloseTo(gravity.appliedKN);
		expect(gravity.unreactedKN).toBe(0);
	}
);

function expectBasementReactions(
	{ graph, gravity }: ReturnType<typeof runStudy>,
	datumZ: number,
	levelHeightM: number
) {
	const byId = new Map(graph.joints.map((joint) => [joint.id, joint.position[2]]));
	const reactionAt = (elevation: number) =>
		gravity.reactions.reduce(
			(total, { joint, forceKN }) =>
				readLevelMatch(required(byId.get(joint), 'reaction joint'), elevation, levelHeightM)
					? total + forceKN
					: total,
			0
		);
	expect(gravity.appliedKN).toBe(120);
	expect(reactionAt(datumZ)).toBe(0);
	expect(reactionAt(datumZ - levelHeightM)).toBeCloseTo(gravity.appliedKN, 8);
	expect(gravity.unreactedKN).toBe(0);
}

test('a partially occupied Voronoi basement carries the full Frame reaction below the deck', () => {
	const { site } = fixture('frontage-strip', 'voronoi-3d', true, 1);
	const ground = 'west/strip/[0,0]/level/0/voronoi-3d/0/0,0,-1/0';
	expect(site.space.cell(ground)?.level).toBe(0);
	const { structureSite } = createOccupiedSite({ site, occupancy: new Map([[ground, 'm1']]) });
	expect(structureSite.occupancy.size).toBe(2);
	expectBasementReactions(
		runStudy(structureSite, { placed: [] }, settings),
		site.lattice.datumZ,
		site.lattice.levelHeightM
	);
});

test.each(['frame', 'stack'] as const)(
	'a raised datum puts the %s basement reactions at +9 m',
	(system) => {
		const plan = createStudyPlan('frontage-strip');
		if (plan.kind !== 'subgrid') throw new Error('Expected the frontage-strip plan');
		const datumZ = 12;
		const length = studySizing.levelHeightM;
		const input = {
			...plan,
			parcels: plan.parcels.map((parcel) => ({ ...parcel, baseZ: datumZ }))
		};
		const addressed = addressSpaceOp.run(input, {
			lattice: 'box',
			storeys: 1,
			basement: true,
			sizing: { ...studySizing, datumZ }
		});
		if (!addressed.ok) throw new Error(addressed.message);
		const site = addressed.value;
		const floor = required(
			site.space.cells.find(({ level }) => level === 0),
			'ground cell'
		);
		const { structureSite } = createOccupiedSite({ site, occupancy: new Map([[floor.id, 'm1']]) });
		const run = runStudy(structureSite, { placed: [] }, { ...settings, system });
		expectBasementReactions(run, datumZ, length);
		expect(run.foundations.map(({ shape }) => shape.kind === 'prism' && shape.top)).toEqual([9]);
	}
);

test.each(['box', 'octet'] as const)(
	'canonical %s bay caps share the datum face by ID',
	(variant) => {
		const {
			site: { lattice }
		} = fixture('frontage-strip', variant, true);
		const below = lattice.cells.filter(({ level }) => level === -1);
		expect(below.length).toBeGreaterThan(0);
		for (const { id, planCellId, ceilingFace } of below) {
			const above = required(
				lattice.cells.find((cell) => cell.level === 0 && cell.planCellId === planCellId),
				'ground bay'
			);
			expect(ceilingFace).toBe(above.floorFace);
			expect(lattice.faces.filter((face) => face.id === ceilingFace)).toHaveLength(1);
			expect(readLatticeBay(lattice, id).ceiling).toEqual(readLatticeBay(lattice, above.id).floor);
		}
	}
);

test('both sides of every shared basement face and every canonical face loop are frozen', () => {
	const { site } = fixture('frontage-strip', 'box', true);
	const below = site.space.cells.filter(({ depth }) => depth > 0);
	const rooms = new Set(below.map(({ id }) => id));
	const loops = new Map(site.lattice.solids.map(({ id, faces }) => [id, faces]));
	let sharedSides = 0;
	for (const { id, faces } of below) {
		const solidFaces = required(loops.get(id), 'basement solid loops');
		expect(Object.isFrozen(solidFaces)).toBe(true);
		for (const [i, loop] of solidFaces.entries()) {
			expect(Object.isFrozen(loop)).toBe(true);
			expect(Reflect.set(loop, 0, 'changed')).toBe(false);
			const { across } = faces[i];
			if (across !== null && rooms.has(across)) sharedSides++;
		}
	}
	expect(sharedSides).toBeGreaterThan(0);
	for (const { corners } of site.lattice.faces) {
		expect(Object.isFrozen(corners)).toBe(true);
		expect(Reflect.set(corners, 0, 'changed')).toBe(false);
	}
});

test('the ray hits the rendered basement wall strip immediately above the footing', () => {
	const { site } = fixture('frontage-strip', 'box', true, 1);
	const above = required(
		site.space.cells.find(({ level }) => level === 0),
		'ground cell'
	);
	const { structureSite, foundations, occupancy } = createOccupiedSite({
		site,
		occupancy: new Map([[above.id, 'm1']])
	});
	const room = belowOf(site, above.id);
	const side = required(
		structureSite.bodies[0].patches.find(
			({ cell, normal }) => cell === room && readFacing(normal) === 'side'
		),
		'basement wall'
	);
	const floor = site.lattice.datumZ - site.lattice.levelHeightM;
	const [x, y] = readLoopCenter(side.inset);
	const { normal } = side;
	const line: Vec3 = [x, y, floor + moduleInsetM / 2];
	const ray = { origin: sum(line, scaled(normal, 0.1)), direction: scaled(normal, -1) };
	expect(pickStudy(ray, structureSite.bodies, [])).toBeUndefined();
	const geometry = readStudyGeometry(site, occupancy, structureSite.bodies, foundations);
	expect(pickStudy(ray, geometry.bodies, [])).toMatchObject({
		kind: 'module',
		module: 'm1',
		cell: room
	});
	const parts = projectStudy(
		site,
		{ occupancy, placed: [], counter: 2 },
		{ ...settings, guide: false },
		undefined,
		geometry
	);
	const drawn = required(
		parts.find(({ id }) => id === 'basement/m1'),
		'drawn basement'
	);
	if (drawn.shape.kind !== 'mesh') throw new Error('Expected the projected wall mesh');
	expect(Array.from(drawn.shape.positions).some((value, i) => i % 3 === 2 && value === floor)).toBe(
		true
	);
});

test('an imported occupied-site foundation output follows its existing bearing node', () => {
	const doc = createStudyDoc(settings);
	const legacy = {
		...doc,
		outputs: { ...doc.outputs, foundations: { node: 'occupied-site', port: 'foundations' } }
	};
	expect(normalizeStudyDoc(legacy).outputs.foundations).toEqual(doc.outputs.foundations);
});

test('every one of the 154 plan and lattice pairs can extend its occupied footprint below grade', () => {
	for (const { id: grid } of planGridChoices)
		for (const lattice of latticeChoices) {
			const { site, seed } = fixture(grid, lattice, true, 1);
			const { occupancy, foundations } = createOccupiedSite({ site, occupancy: seed.occupancy });
			const floor = site.lattice.datumZ - site.lattice.levelHeightM;
			expect(foundations.length, `${grid} × ${lattice}`).toBeGreaterThan(0);
			expect(foundations.every(({ shape }) => shape.kind === 'prism' && shape.top === floor)).toBe(
				true
			);
			expect(seed.occupancy.size).toBeLessThan(occupancy.size);
		}
}, 120_000);

test('cached graph runs keep mutable occupancy, bodies and foundations isolated', () => {
	const { plan, seed } = fixture('frontage-strip', 'box', true);
	const canonical = createStudyDoc({ ...settings, basement: true });
	const doc = {
		...canonical,
		outputs: { ...canonical.outputs, occupied: { node: 'occupied-site', port: 'structureSite' } }
	};
	const evaluator = createArchitectureStudyEvaluator();
	const options = {
		inputs: {
			plan: { value: plan, revision: 'plan' },
			occupancy: { value: seed.occupancy, revision: 'seed' },
			placed: { value: [], revision: 'placed' },
			edits: { value: new Map(), revision: 'edits' }
		}
	};
	function run() {
		const result = readArchitectureStudyGraph(doc, options, evaluator);
		if (!result.ok) throw new Error(result.message);
		return result.value.outputs as {
			site: ArchitectureSite;
			occupancy: Occupancy;
			occupied: { bodies: ModuleBody[] };
			foundations: Part[];
		};
	}
	const first = run();
	const snapshot = structuredClone([first.occupancy, first.occupied.bodies, first.foundations]);
	(first.occupancy as Map<string, string>).clear();
	first.occupied.bodies.pop();
	first.foundations.pop();
	const second = run();
	expect([second.occupancy, second.occupied.bodies, second.foundations]).toEqual(snapshot);
});

test('saved Basement settings toggle the same projection across different plan and lattice choices', () => {
	for (const [grid, lattice] of [
		['polar', 'hex-prism'],
		['bands', 'diagrid']
	] as const) {
		let doc = createStudyDoc({ ...settings, lattice });
		for (const basement of [false, true, false]) {
			doc = setStudyParameter(doc, 'basement', basement);
			const decoded = readGraphDoc(JSON.parse(encodeGraphDoc(doc)));
			if (!decoded.ok) throw new Error(decoded.message);
			const params = readStudyParameters(decoded.value, settings, {
				lattices: latticeChoices,
				systems: ['frame']
			});
			expect(params.basement).toBe(basement);
			const { site, seed } = fixture(grid, lattice, basement);
			const { occupancy } = createOccupiedSite({ site, occupancy: seed.occupancy });
			const parts = projectStudy(site, { ...seed, occupancy }, { ...settings, guide: false });
			expect(parts.some(({ id }) => id.startsWith('basement/'))).toBe(basement);
			expect(parts.some(({ id }) => id.includes('"foundation"'))).toBe(true);
		}
	}
});
