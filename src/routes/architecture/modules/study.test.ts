import { readAddressedStudy } from '../../../lib/world/architecture-studies';
import { expect, test } from 'bun:test';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { required } from '../../../lib/core/invariant';
import { readLoopCenter, readNeighbors } from '../../../lib/domain/address-space';
import {
	moduleOccupancy,
	readModuleBodies,
	readModuleCells,
	readPortRef
} from '../../../lib/domain/module-body';
import { readLoadPath } from '../../../lib/world/architecture-structure';
import { createExample } from './example';
import { clickConnection, clickModule } from './interaction';
import { pickStudy } from './pick';
import { projectStudy, readStudy } from './projection';
import { readStudyConnections } from './study-connections';
import { createSite, type Site } from './study-site';

const view = { system: 'frame', suggestions: true, guide: false };

function example(
	grid: string = defaultPlanGrid,
	lattice: Parameters<typeof createSite>[1] = defaultLattice
) {
	const site = createSite(grid, lattice);
	const state = createExample(site);
	return { site, state, study: readStudy(site, readAddressedStudy(site, state, view), view) };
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
	expect(
		study.connections.some(({ spec }) => spec.ends.every(({ module }) => module === span?.id))
	).toBe(false);
	expect(state.placed.map(({ kind }) => kind)).toEqual(['gangway']);
});

test.each([
	[defaultPlanGrid, defaultLattice],
	['corner-quad', 'antiprism']
] as const)(
	'%s × %s carries every body in Frame while Stack drops the float (FORM-9)',
	(grid, lattice) => {
		const { site, state, study } = example(grid, lattice);
		expect(study.bodies.length).toBe(5);
		expect(study.bodies.every(({ ports }) => ports.length > 0)).toBe(true);
		expect(study.connections.some(({ spec }) => spec.kind === 'collar')).toBe(true);
		expect(study.connections.some(({ spec }) => spec.kind === 'gangway')).toBe(true);
		const connectionSite = { site, occupancy: state.occupancy, bodies: study.bodies };
		const frame = study.loadPath;
		expect(frame.gravity.status).toBe('routed');
		expect(frame.unsupported.size).toBe(0);
		const feet = frame.graph.joints.filter(({ support }) => support !== 'free');
		expect(feet.every(({ position }) => position[2] === 0)).toBe(true);
		const stack = readLoadPath('stack', connectionSite, study.connections);
		expect([...stack.unsupported]).toEqual(['m4']);
		const stackView = { ...view, system: 'stack' };
		expect(
			projectStudy(site, readAddressedStudy(site, state, stackView), stackView).length
		).toBeGreaterThan(0);
	}
);

test('a seam cell joins across the parcels only with shared rights (FORM-12)', () => {
	const shared = createSite(defaultPlanGrid, defaultLattice);
	const own = createSite(defaultPlanGrid, defaultLattice, [['west'], ['east']]);
	const west = required(
		shared.space.cells.find(
			({ level, parcels, faces }) =>
				level === 0 &&
				parcels.includes('west') &&
				faces.some(
					({ across }) => across !== null && shared.space.cell(across)?.parcels.includes('east')
				)
		),
		'west cell beside the seam'
	);
	const face = required(
		west.faces.find(
			({ across }) => across !== null && shared.space.cell(across)?.parcels.includes('east')
		),
		'shared face'
	);
	const east = required(face.across ?? undefined, 'east cell');
	expect(shared.space.boundary(east)).toContainEqual(
		expect.objectContaining({ id: face.id, across: west.id })
	);
	for (const site of [shared, own]) {
		const start = moduleOccupancy.addCell(site, new Map(), west.id, 1);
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

test('two cells of one module make one body and no connector; removal splits it', () => {
	const site = createSite(defaultPlanGrid, defaultLattice);
	const ground = site.space.cells.filter(({ level }) => level === 0).map(({ id }) => id);
	const [a] = ground;
	const b = required(
		readNeighbors(site.space, a).find((id) => ground.includes(id)),
		'second ground cell'
	);
	const c = required(
		readNeighbors(site.space, b).find((id) => id !== a && ground.includes(id)),
		'third ground cell'
	);
	const occupancy = new Map([a, b, c].map((id) => [id, 'm1']));
	expect([...readModuleCells(site, occupancy).keys()]).toEqual(['m1']);
	const bodies = readModuleBodies(site, occupancy);
	expect(
		readStudyConnections({ site: { site, occupancy, bodies }, placed: [] }, true).connections
	).toEqual([]);
	const split = moduleOccupancy.removeCell(site, occupancy, b, 2);
	expect([...readModuleCells(site, split.occupancy).keys()]).toEqual(['m1', 'm2']);
	expect(split.counter).toBe(3);
	expect(() => moduleOccupancy.addCell(site, new Map(), 'nowhere', 1)).toThrow(RangeError);
});

test('a port click pair places a fitting connection and rejects one that does not fit', () => {
	const { site, state, study } = example();
	const quiet = { ...view, suggestions: false };
	const withoutSuggestions = readStudy(site, readAddressedStudy(site, state, quiet), quiet);
	expect(withoutSuggestions.connections.map(({ spec }) => spec.source)).toEqual(['placed']);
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

test('nested hex resets to valid bodies and respects parcel rights', () => {
	const subdivision = 'corner-quad';
	const site = createSite('hex', 'braced', undefined, subdivision);
	const state = createExample(site);
	const reset = readStudy(site, readAddressedStudy(site, state, view), view);
	expect(site.kind).toBe('nested');
	expect(site.parcels).toHaveLength(2);
	expect(reset.bodies.some(({ cells }) => parcelsOf(site, cells).size === 2)).toBe(true);
	expect(reset.connections.some(({ spec }) => spec.kind === 'collar')).toBe(true);
	expect(reset.loadPath.unsupported.size).toBe(0);
	const restricted = createSite('hex', 'braced', [], subdivision);
	expect(
		readStudy(
			restricted,
			readAddressedStudy(restricted, createExample(restricted), view),
			view
		).bodies.every(({ cells }) => parcelsOf(restricted, cells).size === 1)
	).toBe(true);
});
