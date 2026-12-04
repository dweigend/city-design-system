import { expect, test } from 'bun:test';
import { example, fixture } from './example';
import { modulePorts, moduleOccupancy, readGrowthCells, readModuleCells, readPorts } from './index';

const { addCell, applyOccupancy, removeCell } = moduleOccupancy;

test('one multi-parcel address requires all of its rights on add and reset', () => {
	const separate = fixture([['west'], ['east']]);
	const shared = fixture();
	const preset = new Map([
		['west', 'm1'],
		['seam', 'm1'],
		['east', 'm1']
	]);
	expect(() => addCell(separate, new Map(), 'seam', 1)).toThrow('Missing building rights');
	const left = addCell(shared, new Map(), 'west', 1);
	expect(addCell(shared, left.occupancy, 'seam', left.counter, 'm1').module).toBe('m1');
	expect([...applyOccupancy(separate, preset).occupancy]).toEqual([
		['west', 'm1'],
		['east', 'm2']
	]);
	expect([...applyOccupancy(shared, preset).occupancy]).toEqual([...preset]);
});

test('a split keeps the first addressed component and allocates from the running counter', () => {
	const site = fixture();
	const preset = new Map([
		['west', 'm1'],
		['seam', 'm1'],
		['east', 'm1']
	]);
	const state = applyOccupancy(site, preset, 7);
	const split = removeCell(site, state.occupancy, 'seam', state.counter);
	expect([...readModuleCells(site, split.occupancy)]).toEqual([
		['m1', ['west']],
		['m7', ['east']]
	]);
	const removed = removeCell(site, split.occupancy, 'east', split.counter);
	expect(addCell(site, removed.occupancy, 'east', removed.counter).module).toBe('m8');
});

test('a marked foundation foot offers a new body only while its cap is occupied', () => {
	const site = fixture();
	expect(readGrowthCells(site, new Map())).not.toContain('upper');
	const ground = addCell(site, new Map(), 'west', 1);
	expect(readGrowthCells(site, ground.occupancy)).toContain('upper');
	const upper = addCell(site, ground.occupancy, 'upper', ground.counter, ground.module);
	expect(upper.module).toBe('m2');
	expect(
		readGrowthCells(site, removeCell(site, ground.occupancy, 'west', ground.counter).occupancy)
	).not.toContain('upper');
});

test('a rigid union exposes oriented owner-bound ports only on its outer dockable patches', () => {
	const [body] = example();
	const ports = readPorts(body);
	expect(ports).toEqual(body.ports);
	expect(ports).toHaveLength(10);
	expect(modulePorts.definePort(body, 'missing')).toBeUndefined();
	expect(ports.some(({ role }) => role.cell === 'west' && role.across === 'seam')).toBe(false);
	const roof = body.patches.find(({ normal }) => normal[2] === 1);
	if (!roof) throw new Error('Expected roof');
	expect(modulePorts.definePort(body, roof.id)).toMatchObject({
		owner: 'm1',
		socket: roof.id,
		role: { facing: 'roof' },
		frame: { normal: [0, 0, 1] }
	});
	expect(
		modulePorts.definePort({ ...body, patches: [{ ...roof, dockable: false }] }, roof.id)
	).toBeUndefined();
});
