import { describe, expect, test } from 'bun:test';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { readLoopCenter } from '../../../lib/domain/address-space';
import { readStudyConnections } from './study-connections';
import { createExample } from './example';
import { clickConnection, clickModule } from './interaction';
import { readModuleBodies, readPortRef } from '../../../lib/domain/module-body';
import { moduleOccupancy, readModuleCells } from '../../../lib/domain/module-body';
import { pickStudy } from './pick';
import { projectStudy, readStudy } from './projection';
import { createSite, type Site } from './study-site';
import { readLoadPath } from '../../../lib/world/architecture-structure';

const planGridChoices = [defaultPlanGrid, 'corner-quad'] as const;
const latticeChoices = [defaultLattice, 'antiprism'] as const;

const view = { system: 'frame', suggestions: true, guide: false };

function example(
	grid: string = defaultPlanGrid,
	lattice: (typeof latticeChoices)[number] = defaultLattice
) {
	const site = createSite(grid, lattice);
	const state = createExample(site);
	return { site, state, study: readStudy(site, state, view) };
}

const parcelsOf = (site: Site, cells: readonly string[]) =>
	new Set(cells.flatMap((id) => site.space.cell(id)?.parcels ?? []));

test('the fixed example spans one body over several cells of both parcels', () => {
	const { site, state, study } = example();
	const span = study.bodies.find(({ cells }) => parcelsOf(site, cells).size === 2);
	expect(span?.cells.length).toBeGreaterThan(2);
	expect(site.rights).toEqual([['west', 'east']]);
	const inside = new Set(span?.cells);
	const inner = span?.patches.filter(({ across }) => across !== null && inside.has(across));
	expect(inner).toEqual([]);
	const own = study.connections.filter(({ spec }) =>
		spec.ends.every(({ module }) => module === span?.id)
	);
	expect(own).toEqual([]);
	expect(state.placed.map(({ kind }) => kind)).toEqual(['gangway']);
});

describe.each(
	planGridChoices.flatMap((grid) => latticeChoices.map((lattice) => [grid, lattice] as const))
)('the %s grid in the %s lattice (FORM-9)', (grid, lattice) => {
	test('loads its own example: the frame carries every body, the stack drops the float', () => {
		const { site, state, study } = example(grid, lattice);
		expect(study.bodies.length).toBe(5);
		expect(study.bodies.every(({ ports }) => ports.length > 0)).toBe(true);
		expect(study.connections.some(({ spec }) => spec.kind === 'collar')).toBe(true);
		expect(study.connections.some(({ spec }) => spec.kind === 'gangway')).toBe(true);
		const connectionSite = { site, occupancy: state.occupancy, bodies: study.bodies };
		const frame = readLoadPath('frame', connectionSite, study.connections);
		expect(frame.gravity.status).toBe('routed');
		expect(frame.unsupported.size).toBe(0);
		const feet = frame.graph.joints.filter(({ support }) => support !== 'free');
		expect(feet.every(({ position }) => position[2] === 0)).toBe(true);
		const stack = readLoadPath('stack', connectionSite, study.connections);
		expect([...stack.unsupported]).toEqual(['m4']);
		expect(projectStudy(site, state, { ...view, system: 'stack' }).length).toBeGreaterThan(0);
	});
});

/** A west and an east ground cell that name each other across one shared face. */
function seamPair(site: Site) {
	const ground = (parcel: string) =>
		site.space.cells.flatMap(({ id, parcels, level }) =>
			level === 0 && parcels.includes(parcel) ? [id] : []
		);
	for (const west of ground('west'))
		for (const face of site.space.boundary(west)) {
			const east = face.across;
			if (east === null || !site.space.cell(east)?.parcels.includes('east')) continue;
			const back = site.space.boundary(east).find(({ across }) => across === west);
			if (back?.id === face.id) return { west, east };
		}
	return undefined;
}

describe.each(planGridChoices)('building rights on the %s grid (FORM-12)', (grid) => {
	test('a seam cell joins across the parcels with shared rights and not without', () => {
		const shared = createSite(grid, latticeChoices[0]);
		const own = createSite(grid, latticeChoices[0], [['west'], ['east']]);
		for (const site of [shared, own]) {
			const pair = seamPair(site);
			expect(pair).toBeDefined();
			const { west, east } = pair as NonNullable<typeof pair>;
			const start = moduleOccupancy.addCell(site, new Map(), west, 1);
			const joined = moduleOccupancy.addCell(
				site,
				start.occupancy,
				east,
				start.counter,
				start.module
			);
			expect(joined.module === start.module).toBe(site === shared);
		}
	});
});

test('two cells of one module make one body and no connector; removal splits it', () => {
	const site = createSite(planGridChoices[0], latticeChoices[0]);
	const ground = site.space.cells.flatMap(({ id, level }) => (level === 0 ? [id] : []));
	const [a] = ground;
	const b = site.space.boundary(a).find(({ across }) => across && ground.includes(across))
		?.across as string;
	const c = site.space
		.boundary(b)
		.find(({ across }) => across && across !== a && ground.includes(across))?.across as string;
	const first = moduleOccupancy.addCell(site, new Map(), a, 1);
	let occupancy = moduleOccupancy.addCell(site, first.occupancy, b, first.counter, 'm1').occupancy;
	occupancy = moduleOccupancy.addCell(site, occupancy, c, first.counter, 'm1').occupancy;
	expect([...readModuleCells(site, occupancy).keys()]).toEqual(['m1']);
	const bodies = readModuleBodies(site, occupancy);
	expect(
		readStudyConnections({ site: { site, occupancy, bodies }, placed: [] }, true).connections
	).toEqual([]);
	const split = moduleOccupancy.removeCell(site, occupancy, b, first.counter);
	expect([...readModuleCells(site, split.occupancy).keys()]).toEqual(['m1', 'm2']);
	expect(split.counter).toBe(3);
	expect(() => moduleOccupancy.addCell(site, new Map(), 'nowhere', 1)).toThrow(RangeError);
});

test('a port click pair places a fitting connection and rejects one that does not fit', () => {
	const { site, state, study } = example();
	const [first, second] = study.connections.filter(({ spec }) => spec.kind === 'collar');
	const [a, b] = first.spec.ends;
	const hit = (end: typeof a) => ({ kind: 'module' as const, cell: '', ...end });
	let session = clickConnection(site, { state }, hit(a));
	expect(session.picked).toEqual(a);
	session = clickConnection(site, session, hit(b));
	expect(session.state.placed.map(({ kind }) => kind)).toEqual(['gangway', 'collar']);
	const roofs = study.bodies.flatMap(({ ports }) =>
		ports.filter(({ role }) => role.facing === 'roof')
	);
	const [r1, r2] = [roofs[0], roofs.find(({ owner }) => owner !== roofs[0].owner)].map((port) =>
		readPortRef(port as (typeof roofs)[number])
	);
	session = clickConnection(site, { state: session.state }, hit(r1));
	session = clickConnection(site, session, hit(r2));
	expect(session.rejected).toEqual(r2);
	expect(session.state.placed).toHaveLength(2);
	expect(second).toBeDefined();
});

test('suggestions switch off to the placed connections alone', () => {
	const { site, state, study } = example();
	const connectionSite = { site, occupancy: state.occupancy, bodies: study.bodies };
	const { connections: placed } = readStudyConnections({
		site: connectionSite,
		placed: state.placed
	});
	expect(placed.map(({ spec }) => spec.source)).toEqual(['placed']);
	expect(study.connections.length).toBeGreaterThan(placed.length);
});

test('a click from above picks the cell over a body; on the body it selects, then grows it', () => {
	const { site, state, study } = example();
	const span = study.bodies.find(({ id }) => id === 'm3');
	const roof = span?.patches.find(({ normal }) => normal[2] > 0.5);
	const [x, y] = readLoopCenter(roof?.inset ?? []);
	const ray = { origin: [x, y, 100], direction: [0, 0, -1] } as const;
	expect(pickStudy(ray, study.bodies, study.growth)).toMatchObject({ kind: 'growth' });
	const hit = pickStudy(ray, study.bodies, []);
	expect(hit).toMatchObject({ kind: 'module', module: 'm3' });
	const selected = clickModule(site, { state }, hit);
	expect(selected.selected).toBe('m3');
	const grown = clickModule(site, selected, pickStudy(ray, [], study.growth));
	expect(grown.selected).toBe('m3');
	expect(readModuleCells(site, grown.state.occupancy).get('m3')?.length).toBe(
		(span?.cells.length ?? 0) + 1
	);
});

test('a ray through the gap between a body and its cell edge picks nothing', () => {
	const { study } = example();
	const tower = study.bodies.find(({ id }) => id === 'm5');
	const roof = tower?.patches.find(({ normal }) => normal[2] > 0.5);
	const [x, y] = readLoopCenter(roof?.loop ?? []);
	const [cx, cy] = roof?.loop[0] ?? [0, 0];
	const near = [x + (cx - x) * 0.99, y + (cy - y) * 0.99];
	const ray = { origin: [near[0], near[1], 100], direction: [0, 0, -1] } as const;
	expect(pickStudy(ray, study.bodies, [])).toBeUndefined();
});

test('a cross-seam edge tetrahedron is one occupiable address and requires both parcel rights', () => {
	const shared = createSite(defaultPlanGrid, 'antiprism');
	const own = createSite(defaultPlanGrid, 'antiprism', [['west'], ['east']]);
	const edge = shared.space.cells.find(
		({ id, parcels }) => id.startsWith('edge/') && parcels.length === 2
	);
	if (!edge) throw new Error('Expected the fixed antiprism seam tetrahedron');
	expect([...moduleOccupancy.addCell(shared, new Map(), edge.id, 1).occupancy.keys()]).toEqual([
		edge.id
	]);
	expect(() => moduleOccupancy.addCell(own, new Map(), edge.id, 1)).toThrow(
		'Missing building rights'
	);
});

test.each(['corner-quad', 'frontage-strip'] as const)(
	'nested hex / %s resets to valid bodies',
	(subdivision) => {
		const site = createSite('hex', 'braced', undefined, subdivision);
		const state = createExample(site);
		const reset = readStudy(site, createExample(site), view);
		expect(site.kind).toBe('nested');
		expect(site.parcels).toHaveLength(2);
		expect(reset.bodies.some(({ cells }) => parcelsOf(site, cells).size === 2)).toBe(true);
		expect(reset.connections.some(({ spec }) => spec.kind === 'collar')).toBe(true);
		expect(reset.loadPath.unsupported.size).toBe(0);
		expect(projectStudy(site, state, { ...view, system: 'stack' }).length).toBeGreaterThan(0);
		const restricted = createSite('hex', 'braced', [], subdivision);
		expect(
			readStudy(restricted, createExample(restricted), view).bodies.every(
				({ cells }) => parcelsOf(restricted, cells).size === 1
			)
		).toBe(true);
	}
);
