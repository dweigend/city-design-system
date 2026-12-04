import { expect, test } from 'bun:test';
import { createAddressSpace, readBayCells, readNeighbors } from '../../domain/address-space';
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

test('frame distinguishes occupied levels -2 and -1 from unoccupied columns', () => {
	const site = squareSite('box');
	const lattice = {
		...site.lattice,
		cells: site.lattice.cells.map((bay) => ({ ...bay, level: bay.level - 2 }))
	};
	const addressed = createAddressSpace(
		lattice,
		new Map(site.space.cells.map((cell) => [cell.id, cell]))
	);
	if (!addressed.ok) throw new Error(addressed.message);
	const lowered = { ...site, lattice, space: addressed.value };
	const column = lowered.space.cells[0].planCells[0];
	const readLayout = (source: typeof site, cell: string) =>
		structuralSystems.layoutBearings('frame', structureSite(source, new Map([[cell, 'body']])));

	for (const level of [-2, -1]) {
		const cell = lowered.space.cells.find(
			(cell) => cell.level === level && cell.planCells[0] === column
		);
		if (!cell) throw new Error(`Missing occupied level ${level}`);
		const baseline = readLayout(site, cell.id);
		expect(baseline.members.length).toBeGreaterThan(0);
		expect(readLayout(lowered, cell.id)).toEqual(baseline);
	}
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

test('stack routes mutually bearing bodies to ground regardless of module naming', () => {
	const site = squareSite('box', 3);
	const groundA = site.space.cells.find(({ level }) => level === 0);
	if (!groundA) throw new Error('Missing level-0 cell');
	const groundB = readNeighbors(site.space, groundA.id)
		.map((id) => site.space.cell(id))
		.find((cell) => cell && cell.level === 0);
	if (!groundB) throw new Error('Missing adjacent level-0 cell');
	const [colA, colB] = [groundA.planCells[0], groundB.planCells[0]];
	const cellAt = (plan: string, level: number) => {
		const found = site.space.cells.find(
			(cell) => cell.planCells[0] === plan && cell.level === level
		);
		if (!found) throw new Error(`Missing ${plan} level ${level}`);
		return found.id;
	};
	const outerCells = [
		cellAt(colA, 0),
		cellAt(colA, 1),
		cellAt(colA, 2),
		cellAt(colB, 0),
		cellAt(colB, 2)
	];
	const innerCell = cellAt(colB, 1);
	for (const [outer, inner] of [
		['m1', 'm2'],
		['m2', 'm1']
	] as const) {
		const occupancy = new Map<string, string>(outerCells.map((id) => [id, outer]));
		occupancy.set(innerCell, inner);
		const loadPath = readLoadPath('stack', structureSite(site, occupancy), []);
		expect([...loadPath.unsupported]).toEqual([]);
		expect(loadPath.gravity.reactedKN).toBeCloseTo(loadPath.gravity.appliedKN);
	}
});

test('stack reports a floating bearing cycle as unsupported without zero-length members', () => {
	const site = squareSite('box', 5);
	const groundA = site.space.cells.find(({ level }) => level === 0);
	if (!groundA) throw new Error('Missing level-0 cell');
	const groundB = readNeighbors(site.space, groundA.id)
		.map((id) => site.space.cell(id))
		.find((cell) => cell && cell.level === 0);
	if (!groundB) throw new Error('Missing adjacent level-0 cell');
	const [colA, colB] = [groundA.planCells[0], groundB.planCells[0]];
	const cellAt = (plan: string, level: number) => {
		const found = site.space.cells.find(
			(cell) => cell.planCells[0] === plan && cell.level === level
		);
		if (!found) throw new Error(`Missing ${plan} level ${level}`);
		return found.id;
	};
	const cycleAt = (base: number, [a, b, c]: readonly [string, string, string]) =>
		new Map<string, string>([
			[cellAt(colA, base), a],
			[cellAt(colA, base + 1), a],
			[cellAt(colA, base + 2), a],
			[cellAt(colA, base + 3), a],
			[cellAt(colB, base), a],
			[cellAt(colB, base + 1), b],
			[cellAt(colB, base + 2), c],
			[cellAt(colB, base + 3), a]
		]);

	const floating = readLoadPath('stack', structureSite(site, cycleAt(1, ['a', 'b', 'c'])), []);
	expect([...floating.unsupported].sort()).toEqual(['a', 'b', 'c']);
	expect(floating.gravity.reactedKN).toBe(0);

	for (const names of [
		['a', 'b', 'c'],
		['c', 'b', 'a']
	] as const) {
		const grounded = readLoadPath('stack', structureSite(site, cycleAt(0, names)), []);
		expect([...grounded.unsupported]).toEqual([]);
		expect(grounded.gravity.reactedKN).toBeCloseTo(grounded.gravity.appliedKN);
	}

	const mutualGround = new Map<string, string>([
		[cellAt(colA, 0), 'a'],
		[cellAt(colA, 1), 'b'],
		[cellAt(colB, 0), 'b'],
		[cellAt(colB, 1), 'a']
	]);
	const symmetric = readLoadPath('stack', structureSite(site, mutualGround), []);
	expect([...symmetric.unsupported]).toEqual([]);
	expect(symmetric.gravity.reactedKN).toBeCloseTo(symmetric.gravity.appliedKN);
});
