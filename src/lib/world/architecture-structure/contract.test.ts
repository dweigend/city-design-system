import { expect, test } from 'bun:test';
import { readBayCells } from '../../domain/address-space';
import { architectureConnections } from '../architecture-connections';
import { antiprismSite, example, squareSite, structureSite } from './example';
import { readLoadPath, structuralSystems } from './index';

test('frame and stack route the same isolated upper cell differently', () => {
	const { frame, stack } = example();
	expect(structuralSystems.ids).toEqual(['frame', 'stack']);
	expect([...frame.unsupported]).toEqual([]);
	expect(frame.gravity.appliedKN).toBeGreaterThan(0);
	expect(frame.gravity.reactedKN).toBeCloseTo(frame.gravity.appliedKN);
	expect([...stack.unsupported]).toEqual(['upper']);
	expect(stack.gravity.unreactedKN).toBe(stack.gravity.appliedKN);
	expect(stack.gravity.appliedKN).toBe(frame.gravity.appliedKN);
});

test('the tree foot bears through an occupied foundation cap', () => {
	const site = squareSite('tree');
	const foot = site.lattice.nodes.find(({ foundationFoot }) => foundationFoot);
	if (!foot) throw new Error('Missing tree foundation foot');
	const [cap, upper] = site.space.cells.filter(({ joints }) => joints.includes(foot.id));
	expect(cap.level).toBeLessThan(upper.level);
	const occupied = structureSite(
		site,
		new Map([
			[cap.id, 'cap'],
			[upper.id, 'upper']
		])
	);
	const empty = structureSite(site, new Map([[upper.id, 'upper']]));
	const founded = readLoadPath('stack', occupied, []);
	expect(founded.gravity.reactions).toEqual([
		{ joint: 'ground/cap', forceKN: founded.gravity.appliedKN }
	]);
	expect([...readLoadPath('stack', empty, []).unsupported]).toEqual(['upper']);
});

test('the partially occupied antiprism bay retains its 24 members and excludes neighbor apex joints', () => {
	const site = antiprismSite();
	const column = 'west/strip/[1,0]';
	const cell = `${column}/level/2/cell`;
	const modules = structureSite(site, new Map([[cell, 'upper']]));
	const layout = structuralSystems.layoutBearings('frame', modules);
	const { graph } = structuralSystems.resolveStructure('frame', layout, [], modules);
	const joints = new Set(
		[0, 1, 2].flatMap((level) =>
			readBayCells(site.space, `${column}/level/${level}`)
				.filter(({ planCells }) => planCells.every((plan) => plan === column))
				.flatMap(({ joints }) => joints)
		)
	);
	expect(graph.members).toHaveLength(24);
	expect(graph.joints.every(({ id }) => joints.has(id))).toBe(true);
});

test('a passage gangway adds no gravity member while a load collar carries the upper cell', () => {
	const site = squareSite('box');
	const [left, , right] = site.space.cells.filter(({ level }) => level === 0);
	const top = site.space.cells.find(
		({ level, planCells }) => level === 1 && planCells[0] === left.planCells[0]
	);
	if (!top) throw new Error('Missing top cell');
	const modules = structureSite(
		site,
		new Map([
			[left.id, 'left'],
			[right.id, 'right'],
			[top.id, 'top']
		])
	);
	const { connections } = architectureConnections.connect(
		{ site: modules, placed: [] },
		{ suggestions: true }
	);
	const gangway = connections.find(({ spec }) => spec.kind === 'gangway');
	const collar = connections.find(({ spec }) => spec.kind === 'collar');
	expect(gangway?.fit.role).toBe('passage');
	expect(collar?.fit.role).toBe('load');
	if (!gangway || !collar) throw new Error('Missing gangway or collar');

	const baseline = readLoadPath('stack', modules, []);
	expect(readLoadPath('stack', modules, [gangway])).toEqual(baseline);
	const fitted = readLoadPath('stack', modules, [gangway, collar]);
	expect(fitted.gravity.members.find(({ id }) => id === `link/${collar.spec.id}`)?.verticalKN).toBe(
		fitted.loads.find(({ joint }) => joint === 'body/top')?.forceKN
	);
	expect(fitted.gravity.reactedKN).toBe(baseline.gravity.appliedKN);
});
