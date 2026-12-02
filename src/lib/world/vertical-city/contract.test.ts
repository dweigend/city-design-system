import { expect, test } from 'bun:test';
import { createObjectPort, moveObjectPort } from '../../core/object';
import type { Vec2 } from '../../core/geometry';
import { createVerticalMatches, readConnectedBuildings } from './index';
import { verticalExample } from './example';

test('occupied faces open atomically and connect walking and directed service graphs', () => {
	const { city, start, end } = verticalExample();
	expect(new Set(city.spans.map(({ role }) => role))).toEqual(
		new Set(['people', 'water', 'energy'])
	);
	expect(city.openings).toHaveLength(city.spans.length * 2);
	const route = city.movement.readRoute(start, end);
	expect(route?.edges.map(({ kind }) => kind)).toEqual([
		'lane',
		'interior',
		'skywalk',
		'interior',
		'lane'
	]);
	expect(new Set(city.services.edges.map(({ role }) => role))).toEqual(
		new Set(['water', 'energy'])
	);
	for (const edge of city.services.edges) {
		const from = city.services.terminals.find(({ id }) => id === edge.from);
		const to = city.services.terminals.find(({ id }) => id === edge.to);
		expect(from?.access).toMatchObject({ kind: 'service', direction: 'out' });
		expect(to?.access).toMatchObject({ kind: 'service', direction: 'in' });
		expect(city.movement.readNode(edge.from)).toBeUndefined();
	}
	const shells = readConnectedBuildings(city.stock, city.spans, city.openings);
	expect(shells.size).toBe(2);
	expect([...shells.values()].every((parts) => parts.some(({ id }) => id.includes('stairs')))).toBe(
		true
	);
});

test('invalid apertures, opposite directions, disconnected cores and swept obstructions leave no openings', () => {
	const { city } = verticalExample();
	const span = city.spans.find(({ role }) => role === 'people');
	if (!span) throw new Error('Missing fixture skywalk');
	const [a, b] = span.ports;
	const owners = new Set([a.object.owner, b.object.owner]);
	const input = { owners, ports: [a, b], obstacles: [], terrainUpperM: () => 0 };
	expect(createVerticalMatches(input).spans).toHaveLength(1);
	const tiny: readonly Vec2[] = [
		[-0.1, -0.1],
		[0.1, -0.1],
		[0.1, 0.1],
		[-0.1, 0.1]
	];
	const blocked = { ...a, state: 'blocked' as const };
	const inputAperture = { ...a, object: createObjectPort({ ...a.object, aperture: tiny }) };
	const frame = { ...a.object.frame, u: b.object.frame.u, normal: b.object.frame.normal };
	const backward = { ...a, object: createObjectPort({ ...a.object, frame }) };
	for (const bad of [blocked, inputAperture, backward]) {
		expect(createVerticalMatches({ ...input, ports: [bad, b] }).openings).toHaveLength(0);
	}
	const outline: readonly Vec2[] = [
		[23, 0],
		[24, 0],
		[24, 20],
		[23, 20]
	];
	const obstacles = [{ id: 'middle', outline, bottom: 0, top: 12 }];
	expect(createVerticalMatches({ ...input, obstacles }).openings).toHaveLength(0);
	expect(createVerticalMatches({ ...input, terrainUpperM: () => 12 }).openings).toHaveLength(0);
	expect(createVerticalMatches({ ...input, ports: [b, a] }).spans).toEqual(
		createVerticalMatches(input).spans
	);
	const service = city.spans.find(({ role }) => role === 'water');
	if (!service) throw new Error('Missing fixture water terminal');
	const [source, sink] = service.ports;
	if (sink.access.kind !== 'service') throw new Error('Expected service access');
	const wrongDirection = { ...sink, access: { ...sink.access, direction: 'out' as const } };
	const missingRiser = { ...sink, access: { ...sink.access, riser: [] } };
	for (const terminal of [wrongDirection, missingRiser])
		expect(createVerticalMatches({ ...input, ports: [source, terminal] }).spans).toEqual([]);
});

test('a fresh snapshot removes ownerless spans and matches identically after input reordering', () => {
	const { read, buildings, city } = verticalExample();
	expect(read(buildings.toReversed()).spans).toEqual(city.spans);
	expect(read(buildings.slice(1)).openings).toEqual([]);
	const partial = buildings.map((building) => ({
		...building,
		house: {
			...building.house,
			storeys: 1,
			cells: building.house.cells.map((cell) => ({ ...cell, toStorey: Math.min(cell.toStorey, 1) }))
		}
	}));
	expect(read(partial).openings).toEqual([]);
});

test('rigid placement preserves canonical pairs and demolition reopens a blocked nonincident pair', () => {
	const { city } = verticalExample();
	const pair = city.spans.find(({ role }) => role === 'people');
	if (!pair) throw new Error('Missing fixture skywalk');
	const owners = new Set(pair.ports.map(({ object }) => object.owner));
	const input = { owners, ports: pair.ports, obstacles: [], terrainUpperM: () => 0 };
	const fresh = createVerticalMatches(input);
	const obstacle = {
		id: 'unrelated-building',
		outline: [
			[22, 0],
			[24, 0],
			[24, 20],
			[22, 20]
		] as const,
		bottom: 0,
		top: 20
	};
	expect(createVerticalMatches({ ...input, obstacles: [obstacle] }).spans).toHaveLength(0);
	expect(createVerticalMatches(input)).toEqual(fresh);
	const placement = {
		origin: [70, -20, 5],
		u: [0, 1, 0],
		v: [-1, 0, 0],
		normal: [0, 0, 1]
	} as const;
	const moved = pair.ports.map((port) => ({
		...port,
		object: moveObjectPort(port.object, placement)
	}));
	const shifted = createVerticalMatches({ ...input, ports: moved });
	expect(shifted.spans.map(({ id }) => id)).toEqual(fresh.spans.map(({ id }) => id));
	expect(shifted.openings.map(({ id, leftM, rightM }) => [id, leftM, rightM])).toEqual(
		fresh.openings.map(({ id, leftM, rightM }) => [id, leftM, rightM])
	);
});

test('carved ground entrances connect their real stair run to the occupied core', () => {
	const { city, start, end } = verticalExample(1);
	expect(city.stock.every(({ entranceStair }) => entranceStair !== undefined)).toBe(true);
	expect(city.movement.readRoute(start, end)?.edges.some(({ kind }) => kind === 'skywalk')).toBe(
		true
	);
	const shells = readConnectedBuildings(city.stock, city.spans, city.openings);
	expect(
		[...shells.values()].every(
			(parts) =>
				parts.some(({ id }) => id.includes('entry-landing')) &&
				parts.some(({ id }) => id.includes('entrance-stair'))
		)
	).toBe(true);
});
