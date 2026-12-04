import { expect, test } from 'bun:test';
import { latticeChoices, planGridChoices } from '../../../config/module-study';
import type { CellRef } from './address';
import { readConnections } from './connections';
import { createExample } from './example';
import { clickModule, type StudySession } from './interaction';
import { readModuleBodies } from './modules';
import type { Occupancy } from './occupancy';
import { createSite, type Site } from './site';
import { readLoadPath } from './structure';

const at = (site: Site, plan: string, level: number) =>
	site.space.cells.find(
		(cell) => site.space.planOf(cell) === plan && site.space.levelOf(cell) === level
	) as CellRef;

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
		const floating = site.space.cells.filter((cell) => {
			if (site.space.levelOf(cell) < 1) return false;
			return !stackUnsupported(site, new Map([[cell, 'm1']])).has('m1');
		});
		expect(floating).toEqual([]);
	}
});

test('a rigid U body with one standing leg and a shorter hanging leg is carried', () => {
	for (const lattice of latticeChoices) {
		const site = createSite(planGridChoices[0], lattice);
		const a = site.space.planOf(site.space.cells[0]);
		const ground = (plan: string) => at(site, plan, 0);
		const neighbour = (plan: string, not: readonly string[]) =>
			site.space
				.boundary(ground(plan))
				.map(({ across }) => (across ? site.space.planOf(across) : ''))
				.find(
					(next) => next && !not.includes(next) && site.space.levelOf(ground(next)) === 0
				) as string;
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
		const occupancy = new Map(cells.map((cell) => [cell, 'm1']));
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
	const placed = readConnections(
		{ site, occupancy: session.state.occupancy, bodies },
		session.state.placed,
		false
	);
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
		(cell) => site.space.levelOf(cell) === 0 && !session.state.occupancy.has(cell)
	) as CellRef;
	const grown = clickModule(site, { state: session.state }, growthHit(free));
	expect(grown.selected).not.toBe(last);
});
