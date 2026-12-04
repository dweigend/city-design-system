import { expect, test } from 'bun:test';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { readBayCells, readNeighbors, type CellRef } from '../../../lib/domain/address-space';
import {
	latticeChoices as allLattices,
	planGridChoices as allGrids
} from '../../../lib/world/architecture-site';
import { readStudyConnections } from './study-connections';
import { createExample } from './example';
import { clickModule, type StudySession } from './interaction';
import { readModuleBodies } from '../../../lib/domain/module-body';
import { readGrowthCells, readModuleCells, type Occupancy } from '../../../lib/domain/module-body';
import { createSite, type Site } from './study-site';
import { readLoadPath } from '../../../lib/world/architecture-structure';

const planGridChoices = [defaultPlanGrid, 'corner-quad'] as const;
const latticeChoices = [defaultLattice, 'antiprism'] as const;
const at = (site: Site, plan: string, level: number) =>
	readBayCells(site.space, `${plan}/level/${level}`);

function stackUnsupported(site: Site, occupancy: Occupancy) {
	const bodies = readModuleBodies(site, occupancy);
	return readLoadPath('stack', { site, occupancy, bodies }, []).unsupported;
}

const growthHit = (cell: CellRef) => ({ kind: 'growth' as const, cell });
const moduleHit = (module: string, cell: CellRef) => ({
	kind: 'module' as const,
	module,
	cell,
	socket: ''
});

test('a lone upper module in the antiprism stack never bears on a slanted outer face', () => {
	for (const grid of planGridChoices) {
		const site = createSite(grid, 'antiprism');
		const floating = site.space.cells.filter(({ id, level }) => {
			if (level < 1) return false;
			return !stackUnsupported(site, new Map([[id, 'm1']])).has('m1');
		});
		expect(floating).toEqual([]);
	}
});

test('a rigid U body with one standing leg and a shorter hanging leg is carried', () => {
	for (const lattice of latticeChoices) {
		const site = createSite(planGridChoices[0], lattice);
		const a = site.space.cells[0].planCells[0];
		const ground = (plan: string) => at(site, plan, 0);
		const neighbour = (plan: string, not: readonly string[]) =>
			site.space
				.boundary(ground(plan)[0].id)
				.map(({ across }) => (across ? site.space.cell(across)?.planCells[0] : ''))
				.find((next) => next && !not.includes(next) && ground(next).length > 0) as string;
		const b = neighbour(a, [a]);
		const c = neighbour(b, [a, b]);
		const cells = [
			at(site, a, 0),
			at(site, a, 1),
			at(site, a, 2),
			at(site, b, 2),
			at(site, c, 1),
			at(site, c, 2)
		];
		const occupancy = new Map(cells.flat().map(({ id }) => [id, 'm1']));
		expect([...stackUnsupported(site, occupancy)]).toEqual([]);
	}
});

test('a gangway filled by a grown module does not come back when the cell is removed', () => {
	const site = createSite(planGridChoices[0], latticeChoices[0]);
	const state = createExample(site);
	const [gangway] = state.placed;
	const gap = readModuleBodies(site, state.occupancy)
		.flatMap(({ ports }) => ports)
		.find((port) => port.owner === gangway.ends[0].module && port.socket === gangway.ends[0].socket)
		?.role.across as CellRef;
	let session: StudySession = clickModule(site, { state }, moduleHit(gangway.ends[0].module, gap));
	session = clickModule(site, session, growthHit(gap));
	expect(session.state.occupancy.get(gap)).toBe(gangway.ends[0].module);
	session = clickModule(site, session, moduleHit(gangway.ends[0].module, gap));
	const bodies = readModuleBodies(site, session.state.occupancy);
	const { connections: placed } = readStudyConnections({
		site: { site, occupancy: session.state.occupancy, bodies },
		placed: session.state.placed
	});
	expect(placed.map(({ spec }) => spec.kind)).toEqual([]);
});

test('a new body never reuses the ID of a deleted body', () => {
	const site = createSite(planGridChoices[0], latticeChoices[0]);
	const state = createExample(site);
	const last = [...new Set(state.occupancy.values())].at(-1) as string;
	let session: StudySession = { state, selected: last };
	for (const [cell, module] of state.occupancy)
		if (module === last)
			session = clickModule(site, { ...session, selected: last }, moduleHit(last, cell));
	expect([...session.state.occupancy.values()]).not.toContain(last);
	const free = site.space.cells.find(
		({ id, level }) => level === 0 && !session.state.occupancy.has(id)
	)?.id as CellRef;
	const grown = clickModule(site, { state: session.state }, growthHit(free));
	expect(grown.selected).not.toBe(last);
});

test.each([
	['braced', 359],
	['centered', 619],
	['tetrahedral', 467]
] as const)('the %s frame retains all %i members of the occupied columns', (lattice, count) => {
	const site = createSite(defaultPlanGrid, lattice);
	const occupancy = new Map(site.space.cells.map(({ id }) => [id, 'm1']));
	const bodies = readModuleBodies(site, occupancy);
	const { graph } = readLoadPath('frame', { site, occupancy, bodies }, []);
	expect(graph.members).toHaveLength(count);
	expect(new Set(graph.members.map(({ id }) => id)).size).toBe(count);
});

for (const { id: grid } of allGrids) {
	test.each(allLattices)(`${grid} / %s resets to face-connected module bodies`, (lattice) => {
		const site = createSite(grid, lattice);
		const { occupancy } = createExample(site);
		const modules = readModuleCells(site, occupancy);
		expect(modules.size).toBeGreaterThan(0);
		for (const [module, [first, ...others]] of modules) {
			const seen = new Set([first]);
			for (const cell of seen)
				for (const neighbor of readNeighbors(site.space, cell))
					if (occupancy.get(neighbor) === module) seen.add(neighbor);
			expect([...seen].sort()).toEqual([first, ...others].sort());
		}
	});
}

function treeFootPair() {
	const site = createSite(defaultPlanGrid, 'tree');
	const foot = site.lattice.nodes.find(({ foundationFoot }) => foundationFoot);
	if (!foot) throw new Error('Missing tree foot in the study fixture');
	const [cap, upper] = site.space.cells.filter(({ joints }) => joints.includes(foot.id));
	return { site, cap, upper };
}

test('a tree foot becomes a new body site when its foundation cap is built', () => {
	const { site, cap, upper } = treeFootPair();
	const state = { occupancy: new Map<CellRef, string>(), placed: [], counter: 1 };
	expect(readNeighbors(site.space, cap.id)).not.toContain(upper.id);
	expect(readGrowthCells(site, state.occupancy)).not.toContain(upper.id);
	const founded = clickModule(site, { state }, growthHit(cap.id));
	const offered = readGrowthCells(site, founded.state.occupancy);
	expect(offered).toContain(upper.id);
	const placed = clickModule(site, founded, growthHit(upper.id));
	expect([...placed.state.occupancy]).toEqual([
		[cap.id, 'm1'],
		[upper.id, 'm2']
	]);
	const removed = clickModule(site, founded, moduleHit('m1', cap.id));
	expect(readGrowthCells(site, removed.state.occupancy)).not.toContain(upper.id);
});

test('a tree foot transfers stack load through an occupied cap only', () => {
	const { site, cap, upper } = treeFootPair();
	const readStack = (occupancy: Occupancy) =>
		readLoadPath('stack', { site, occupancy, bodies: readModuleBodies(site, occupancy) }, []);
	const grounded = readStack(
		new Map([
			[cap.id, 'm1'],
			[upper.id, 'm2']
		])
	);
	const floating = readStack(new Map([[upper.id, 'm2']]));
	expect(floating.graph.members).toEqual([]);
	expect([...floating.unsupported]).toEqual(['m2']);
	expect(grounded.graph.members).toContainEqual(
		expect.objectContaining({ from: 'body/m1', to: 'body/m2' })
	);
	const height = (id: string) =>
		grounded.graph.joints.find((joint) => joint.id === id)?.position[2] ?? 0;
	expect(height('body/m2')).toBeGreaterThan(height('body/m1'));
	expect([...grounded.unsupported]).toEqual([]);
});

test('the antiprism preset requires shared rights for both multi-parcel units and bodies', () => {
	const own = createSite(defaultPlanGrid, 'antiprism', []);
	const shared = createSite(defaultPlanGrid, 'antiprism');
	const preset = createExample(own);
	const cellParcels = (site: Site, cell: string) => site.space.cell(cell)?.parcels ?? [];
	expect(preset.occupancy.size).toBeGreaterThan(0);
	const units = [...preset.occupancy.keys()];
	expect(units.filter((cell) => cellParcels(own, cell).length > 1)).toEqual([]);
	const bodyParcels = (site: Site, cells: readonly string[]) =>
		new Set(cells.flatMap((cell) => cellParcels(site, cell)));
	const modules = readModuleCells(own, preset.occupancy);
	expect([...modules].filter(([, cells]) => bodyParcels(own, cells).size > 1)).toEqual([]);
	expect(new Set(units.flatMap((cell) => cellParcels(own, cell)))).toEqual(
		new Set(['west', 'east'])
	);
	const allowed = createExample(shared);
	const span = readModuleCells(shared, allowed.occupancy).get('m3') ?? [];
	expect(bodyParcels(shared, span)).toEqual(new Set(['west', 'east']));
	expect([...allowed.occupancy.keys()].some((cell) => cellParcels(shared, cell).length > 1)).toBe(
		true
	);
	const westHalf = span.find((cell) => {
		const parcels = cellParcels(shared, cell);
		return parcels.length === 1 && parcels[0] === 'west';
	});
	const eastHalf = span.find((cell) => {
		const parcels = cellParcels(shared, cell);
		return parcels.length === 1 && parcels[0] === 'east';
	});
	expect(westHalf).toBeDefined();
	expect(eastHalf).toBeDefined();
	expect(preset.occupancy.get(westHalf as string)).toBeDefined();
	expect(preset.occupancy.get(eastHalf as string)).toBeDefined();
	expect(preset.occupancy.get(westHalf as string)).not.toBe(
		preset.occupancy.get(eastHalf as string)
	);
});
