import { expect, test } from 'bun:test';
import type { Vec2 } from '../../lib/core/geometry';
import { createMovementNetwork } from '../../lib/domain/movement-network';
import { buildTestHouse } from '../../lib/world/architecture-studies';
import { readStoreSites, readSupplySystem, type SupplyHouse } from './network';

// A lane that falls from west to east with one side lane: a — b — c, and d above b.
const network = createMovementNetwork(
	[
		{ id: 'a', position: [0, 0, 6], level: 'ground' },
		{ id: 'b', position: [100, 0, 4], level: 'ground' },
		{ id: 'c', position: [200, 0, 2], level: 'ground' },
		{ id: 'd', position: [100, 80, 5], level: 'ground' },
		{ id: 'platform', position: [100, 0, 30], level: 4 }
	],
	[
		{ id: 'ab', kind: 'lane', nodeIds: ['a', 'b'], cost: 100 },
		{ id: 'cb', kind: 'lane', nodeIds: ['c', 'b'], cost: 100 },
		{ id: 'bd', kind: 'lane', nodeIds: ['b', 'd'], cost: 80 }
	]
);
const flat = (x: number) => ({ height: 6 - x / 50, waterKind: null, waterClearance: Infinity });
const siting = { offsetM: 30, radiusM: { water: 10, power: 5 } };
const houses: SupplyHouse[] = [
	{ index: 0, nodeId: 'a', door: [0, 10], roofZ: 60 },
	{ index: 1, nodeId: 'd', door: [100, 80], roofZ: 40 },
	{ index: 2, nodeId: undefined, door: [50, 50], roofZ: 20 }
];
const site = { nodeId: 'c', ground: [230, 0, 2] as const };
const options = { shift: [0, 0] as Vec2, liftM: 1, hasRiser: () => false };

test('puts water on the lowest open ground and power farthest from it', () => {
	const sites = readStoreSites(network, [], flat, siting);
	expect(sites?.water.nodeId).toBe('c');
	expect(sites?.power.nodeId).toBe('a');
	expect(sites?.water.ground[0]).toBeGreaterThan(200);
});

test('keeps the whole store clear of water and house edges', () => {
	const bank = (x: number) => ({
		...flat(x),
		waterClearance: Math.abs(235 - x),
		waterKind: x > 235 ? 'river' : null
	});
	expect(readStoreSites(network, [], bank, siting)?.water.nodeId).not.toBe('c');

	const wall: Vec2[] = [
		[220, 0],
		[240, 0],
		[240, 60],
		[220, 60]
	];
	expect(readStoreSites(network, [wall], flat, siting)?.water.nodeId).not.toBe('c');
	const enclosing: Vec2[] = [
		[205, -50],
		[260, -50],
		[260, 50],
		[205, 50]
	];
	expect(readStoreSites(network, [enclosing], flat, siting)?.water.nodeId).not.toBe('c');
});

test('omits the pair when there are fewer than two clear sites', () => {
	const wetExceptWest = (x: number) => ({
		...flat(x),
		waterClearance: 0 - x,
		waterKind: x >= 0 ? 'river' : null
	});
	expect(readStoreSites(network, [], wetExceptWest, siting)).toBeUndefined();
	expect(readStoreSites({ nodes: network.nodes.slice(0, 1) }, [], flat, siting)).toBeUndefined();
});

test('shares each lane between the houses that walk it and points it at the store', () => {
	const system = readSupplySystem('water', network, houses, site, options);
	expect(system.served).toEqual([0, 1]);
	const lanes = system.branches.filter(({ role }) => role === 'lane');
	expect(lanes.length).toBe(3);
	const eastward = lanes.find(({ points }) => points[0][0] === 100 && points.at(-1)?.[0] === 200);
	expect(eastward?.outletM).toBeCloseTo(30, 9);
	const trunk = system.branches.find(({ role }) => role === 'trunk');
	expect(trunk?.outletM).toBe(0);
	expect(trunk?.points.at(-1)).toEqual([230, 0, 3]);
});

test('measures every conduit from the store so pulses pass from one to the next', () => {
	const { branches } = readSupplySystem('water', network, houses, site, options);
	const from = (x: number, y: number) =>
		branches.find(
			({ role, points }) => role === 'lane' && points[0][0] === x && points[0][1] === y
		);
	const west = from(0, 0);
	const side = from(100, 80);
	const east = from(100, 0);
	expect(west?.outletM).toBeCloseTo((east?.outletM ?? 0) + (east?.lengthM ?? 0), 9);
	expect(side?.outletM).toBeCloseTo(west?.outletM ?? 0, 9);
});

test('adds a stub where a door stands off its lane and a riser under a supplying roof', () => {
	const system = readSupplySystem('power', network, houses, site, {
		...options,
		hasRiser: ({ index }) => index === 0
	});
	const stubs = system.branches.filter(({ role }) => role === 'stub');
	const risers = system.branches.filter(({ role }) => role === 'riser');
	expect(stubs.length).toBe(1);
	expect(stubs[0].lengthM).toBe(10);
	expect(risers.length).toBe(1);
	expect(risers[0].points[0]).toEqual([0, 10, 60]);
	expect(risers[0].outletM).toBeCloseTo(stubs[0].outletM + stubs[0].lengthM, 9);
	expect(system.branches.every(({ id }) => id.startsWith('power/'))).toBe(true);
});

test('shifts a whole system sideways and rejects an unknown store node', () => {
	const shifted = readSupplySystem('water', network, houses, site, { ...options, shift: [0, 2] });
	expect(shifted.branches.every(({ points }) => points.every(([, y]) => y >= 2))).toBe(true);
	expect(() =>
		readSupplySystem('water', network, houses, { ...site, nodeId: 'missing' }, options)
	).toThrow('unknown-store-node');
});

test('uses the live basin passport interfaces as the water storage and conduit source', () => {
	const { bodies } = buildTestHouse(7, { id: 'th-23', storeyM: 20 });
	const withBasin = [{ ...houses[0], modules: bodies }];
	const water = readSupplySystem('water', network, withBasin, site, options);
	const [storage] = water.waterStorage ?? [];
	expect(storage?.capacityM3).toBeGreaterThan(0);
	const outlet = storage?.outlets[0].aperture.frame.origin;
	if (!outlet) throw new RangeError('Missing basin outlet');
	const risers = water.branches.filter(({ role }) => role === 'riser');
	expect(risers).toHaveLength(2);
	expect(risers.map(({ points }) => points[0])).toContainEqual([
		outlet[0],
		outlet[1],
		outlet[2] + options.liftM
	]);
	const withoutPorts = [{ ...houses[0], modules: bodies.map((body) => ({ ...body, ports: [] })) }];
	const closed = readSupplySystem('water', network, withoutPorts, site, {
		...options,
		hasRiser: () => true
	});
	expect(closed.waterStorage).toBeUndefined();
	expect(closed.branches.filter(({ role }) => role === 'riser')).toEqual([]);
	expect(readSupplySystem('power', network, withBasin, site, options).waterStorage).toBeUndefined();
});
