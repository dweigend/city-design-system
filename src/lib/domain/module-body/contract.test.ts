import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import type { AddressSpace, CellRef } from '../address-space';
import { example, fixture } from './example';
import {
	bodyPlacementDefaults,
	fitModuleBody,
	modulePorts,
	moduleOccupancy,
	readGrowthCells,
	readModuleBodies,
	readModuleCells,
	readPorts,
	type ModuleSite
} from './index';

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
	expect(left.moves).toEqual([]);
	expect(addCell(shared, left.occupancy, 'seam', left.counter, 'm1')).toMatchObject({
		module: 'm1',
		moves: []
	});
	const applied = applyOccupancy(separate, preset);
	expect([...applied.occupancy]).toEqual([
		['west', 'm1'],
		['east', 'm2']
	]);
	expect(applied.moves).toEqual([{ cell: 'east', from: 'm1', to: 'm2' }]);
	expect(applyOccupancy(shared, preset)).toMatchObject({ occupancy: preset, moves: [] });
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
	expect(split.moves).toEqual([{ cell: 'east', from: 'm1', to: 'm7' }]);
	const removed = removeCell(site, split.occupancy, 'east', split.counter);
	expect(removed.moves).toEqual([]);
	expect(addCell(site, removed.occupancy, 'east', removed.counter).module).toBe('m8');
});

test('a preset reports only final reassignments, ordered by cell regardless of fill order', () => {
	const site = fixture();
	const planned = new Map([
		['west', 'm1'],
		['upper', 'm1'],
		['east', 'm1']
	]);
	const result = applyOccupancy(site, planned);
	expect([...result.occupancy]).toEqual([
		['west', 'm1'],
		['upper', 'm3'],
		['east', 'm2']
	]);
	expect(result.moves).toEqual([
		{ cell: 'east', from: 'm1', to: 'm2' },
		{ cell: 'upper', from: 'm1', to: 'm3' }
	]);
	expect(removeCell(site, result.occupancy, 'seam', result.counter).moves).toEqual([]);
});

test('a module site can carry an opaque passport beside the address space', () => {
	const site = fixture();
	const passport = Object.freeze({ owner: 'site' });
	const carrying: ModuleSite = { ...site, passport };
	const empty = new Map();
	expect(addCell(carrying, empty, 'west', 1)).toEqual(addCell(site, empty, 'west', 1));
	expect(carrying.passport).toBe(passport);
	expect(carrying.space).toBe(site.space);
	expect(carrying.space).not.toHaveProperty('passport');
});

test('applying a merge reports moves from previous occupancy and advances past retired IDs', () => {
	const site = fixture();
	const previous = new Map([
		['west', 'm1'],
		['seam', 'm2']
	]);
	const planned = new Map([
		['west', 'm1'],
		['seam', 'm1']
	]);
	const merged = applyOccupancy(site, planned, undefined, previous);
	expect(merged.moves).toEqual([{ cell: 'seam', from: 'm2', to: 'm1' }]);
	expect(merged.occupancy).toEqual(planned);
	expect(merged.counter).toBe(3);

	const disconnected = new Map(planned).set('upper', 'm1');
	const split = applyOccupancy(site, disconnected, 2, previous);
	expect(split.occupancy.get('upper')).toBe('m3');
	expect(split.counter).toBe(4);
	expect(split.moves).toEqual(merged.moves);
});

test('occupancy splitting reads prototype methods on a class-based address space', () => {
	class PrototypeSpace implements AddressSpace {
		constructor(private readonly source: AddressSpace) {}

		get cells() {
			return this.source.cells;
		}

		cell(id: CellRef) {
			return this.source.cell(id);
		}

		boundary(id: CellRef) {
			return this.source.boundary(id);
		}

		bayCells(bay: string) {
			return this.source.bayCells(bay);
		}
	}

	const original = fixture();
	const site = { ...original, space: new PrototypeSpace(original.space) };
	const preset = new Map([
		['west', 'm1'],
		['seam', 'm1'],
		['east', 'm1']
	]);
	const applied = applyOccupancy(site, preset);
	expect(applied.occupancy).toEqual(preset);
	expect(removeCell(site, applied.occupancy, 'seam', applied.counter).moves).toEqual([
		{ cell: 'east', from: 'm1', to: 'm2' }
	]);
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

test('custom occupancy IDs keep a valid counter and generated IDs skip occupied ones', () => {
	const site = fixture();
	const state = applyOccupancy(site, new Map([['west', 'house']]));
	expect(state.counter).toBe(1);
	const east = addCell(site, state.occupancy, 'east', state.counter);
	expect(east.module).toBe('m1');
	const seam = addCell(site, east.occupancy, 'seam', state.counter);
	expect(seam.module).toBe('m2');
	const upper = addCell(site, seam.occupancy, 'upper', seam.counter);
	expect(upper.module).toBe('m3');
	expect([...readModuleCells(site, upper.occupancy)]).toEqual([
		['m1', ['east']],
		['m2', ['seam']],
		['m3', ['upper']],
		['house', ['west']]
	]);
	const imported = new Map([
		['west', 'm01'],
		['east', 'm9007199254740992']
	]);
	expect(applyOccupancy(site, imported).counter).toBe(1);
});

test('occupancy operations reject invalid explicit counters before editing', () => {
	const site = fixture();
	const occupancy = new Map([['west', 'house']]);
	for (const counter of [NaN, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
		expect(() => applyOccupancy(site, occupancy, counter)).toThrow(RangeError);
		expect(() => addCell(site, occupancy, 'east', counter)).toThrow(RangeError);
		expect(() => removeCell(site, occupancy, 'west', counter)).toThrow(RangeError);
	}
});

test('applyOccupancy relabels distinct modules without rescanning all site cells per module', () => {
	const base = fixture();
	let cellReads = 0;
	const countedCells = new Proxy(base.space.cells, {
		get(target, property, receiver) {
			if (typeof property === 'string' && /^\d+$/.test(property)) cellReads += 1;
			return Reflect.get(target, property, receiver);
		}
	});
	const site: ModuleSite = {
		...base,
		space: {
			cells: countedCells,
			cell: (id) => base.space.cell(id),
			boundary: (id) => base.space.boundary(id),
			bayCells: (id) => base.space.bayCells(id)
		}
	};
	const planned = new Map(base.space.cells.map(({ id }, index) => [id, `m${index + 1}`]));
	applyOccupancy(site, planned);
	expect(cellReads).toBeLessThanOrEqual(base.space.cells.length);
});

test('the legacy multi-cell shell and ordered aperture data retain their frozen bytes', () => {
	const bodies = example();
	const hash = new Bun.CryptoHasher('sha256').update(JSON.stringify(bodies)).digest('hex');
	expect(hash).toBe('74a08c627df03309202300260098745b1dc91149922aeea20e3a4fe18f326c55');
	const [body] = bodies;
	expect(fitModuleBody(body, { ...bodyPlacementDefaults, body: body.id })).toBe(body);
});

test('a setback keeps a shared two-cell shell welded and rejects collapse', () => {
	const [body] = example();
	const settings = { ...bodyPlacementDefaults, body: body.id, fill: [0.5, 0.75, 0.6] as const };
	const placed = fitModuleBody(body, { ...settings, setbackM: 0.2 });
	const points = new Map<string, Vec3>();
	for (const { vertices, inset } of placed.patches) {
		vertices.forEach((key, index) => {
			const previous = points.get(key);
			if (previous) expect(inset[index]).toEqual(previous);
			points.set(key, inset[index]);
		});
	}
	expect(points.size).toBe(12);
	expect(() => fitModuleBody(body, { ...settings, setbackM: 10 })).toThrow(/collapse|boundary/);
});

test('generated profiles keep stable named faces as the fill changes', () => {
	const [body] = readModuleBodies(fixture(), new Map([['west', 'm1']]));
	for (const profile of ['box', 'faceted-round'] as const) {
		const params = { ...bodyPlacementDefaults, body: body.id, profile };
		const full = fitModuleBody(body, params);
		const partial = fitModuleBody(body, { ...params, fill: [0.5, 0.75, 0.6], setbackM: 0.2 });
		expect(partial.cells).toEqual(body.cells);
		expect(partial.ports.map(({ socket }) => socket)).toEqual(
			full.ports.map(({ socket }) => socket)
		);
		expect(partial.ports.some(({ role }) => role.across === 'seam')).toBe(true);
		expect(partial.patches.map(({ id }) => id)).toEqual(full.patches.map(({ id }) => id));
		expect(partial.patches.map(({ inset }) => inset)).not.toEqual(
			full.patches.map(({ inset }) => inset)
		);
	}
});
