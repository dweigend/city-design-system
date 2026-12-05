import { expect, test } from 'bun:test';
import {
	createExternalStairObject,
	createMovementNetwork,
	readStairFlight,
	type MovementLink,
	type MovementNode
} from './index';
import { externalStairExample, movementExample } from './example';

test('orders equal costs by settled node and stable link IDs', () => {
	const nodes: MovementNode[] = [
		{ id: 'start', position: [0, 0, 0], level: 'ground' },
		{ id: 'a', position: [3, 0, 4], level: 1 },
		{ id: 'b', position: [0, 3, 4], level: 1 },
		{ id: 'end', position: [3, 3, 0], level: 'ground' },
		{ id: 'isolated', position: [1, 1, 0], level: 'ground' }
	];
	const link = (id: string, from: string, to: string): MovementLink => ({
		id,
		nodeIds: [from, to],
		cost: 5,
		kind: 'any'
	});
	const links = [
		link('b-start', 'start', 'b'),
		link('b-end', 'b', 'end'),
		link('a-start-2', 'start', 'a'),
		link('a-end', 'a', 'end'),
		link('a-start-1', 'start', 'a')
	];
	const first = createMovementNetwork(nodes, links);
	const reversed = createMovementNetwork([...nodes].reverse(), [...links].reverse());
	const route = first.readRoute('start', 'end');
	expect(route).toEqual(reversed.readRoute('start', 'end'));
	expect(route?.edges.map(({ id }) => id)).toEqual(['a-start-1', 'a-end']);
	expect(route?.lengthM).toBe(10);
	expect(route?.climbM).toBe(4);
	expect(first.readRoute('start', 'isolated')).toBeUndefined();
	expect(first.readComponents().get('isolated')).toBe('isolated');
});

test('measures climbs in traversal direction along caller-provided centerlines', () => {
	const example = movementExample();
	expect(example.readRoute('west', 'east')?.edges[0].kind).toBe('gravel');
	expect(example.readRoute('lookout', 'east')?.climbM).toBe(0);
	expect(example.readRoute('east', 'lookout')?.climbM).toBe(2);
	expect(example.readRoute('east', 'east')).toEqual({
		nodes: ['east'],
		edges: [],
		cost: 0,
		climbM: 0,
		lengthM: 0
	});
});

test('rejects costs that can overflow before indexing a connected route', () => {
	const nodes: MovementNode[] = ['start', 'mid', 'end'].map((id, i) => ({
		id,
		level: 'ground',
		position: [i, 0, 0]
	}));
	expect(() =>
		createMovementNetwork(nodes, [
			{ id: 'a', kind: 'walk', nodeIds: ['start', 'mid'], cost: 1e308 },
			{ id: 'b', kind: 'walk', nodeIds: ['mid', 'end'], cost: 1e308 }
		])
	).toThrow(RangeError);
});

test('rejects XYZ positions with a missing component', () => {
	// Runtime input can violate its declared tuple type.
	const short = [1, 2] as unknown as MovementNode['position'];
	const sparse = new Array<number>(3) as unknown as MovementNode['position'];
	for (const position of [short, sparse])
		expect(() => createMovementNetwork([{ id: 'a', position, level: 'ground' }], [])).toThrow(
			RangeError
		);
});

test('orders links by UTF-16 ID and rejects duplicate IDs before measuring links', () => {
	const nodes: MovementNode[] = ['start', 'end'].map((id, i) => ({
		id,
		position: [i, 0, 0],
		level: 'ground'
	}));
	const links: MovementLink[] = ['é', 'z', 'Z'].map((id) => ({
		id,
		kind: 'walk',
		cost: 1,
		nodeIds: ['start', 'end']
	}));
	expect(createMovementNetwork(nodes, links).edges.map(({ id }) => id)).toEqual(['Z', 'z', 'é']);
	expect(links.map(({ id }) => id)).toEqual(['é', 'z', 'Z']);
	const invalid = { ...links[1], cost: 0 };
	expect(() => createMovementNetwork(nodes, [...links, invalid])).toThrow('Invalid movement IDs');
	expect(() => createMovementNetwork(nodes, [{ ...invalid, id: '' }])).toThrow(
		'Invalid movement IDs'
	);
});

test('fits a flight with the fewest risers and treads no longer than walkable', () => {
	expect(readStairFlight(3, 20)).toEqual({ risers: 17, goingM: 17 * 0.34, treadM: 0.34 });
	const tight = readStairFlight(3, 5);
	expect(tight?.risers).toBe(17);
	expect(tight?.goingM).toBeCloseTo(5, 9);
	expect(readStairFlight(3, 4)).toBeUndefined();
	expect(readStairFlight(0, 4)).toBeUndefined();
});

test('an external run draws treads, plinth and rail in their own slots with end anchors', () => {
	const stair = externalStairExample();
	expect(stair.parts.map(({ slot }) => slot)).toEqual(['stairs', 'stair-plinth', 'stair-rail']);
	expect(stair.anchors.map(({ name }) => name)).toEqual(['start', 'end']);
	const heights = stair.parts
		.filter(({ slot }) => slot === 'stair-plinth')
		.flatMap(({ shape }) =>
			shape.kind === 'mesh' ? shape.positions.filter((_, i) => i % 3 === 2) : []
		);
	expect(Math.min(...heights)).toBe(0);
	expect(Math.max(...heights)).toBeCloseTo(3, 9);
});

test('a run without plinth and rail keeps only treads, and ground pieces stay undrawn', () => {
	const bare = createExternalStairObject({
		id: 'bare',
		points: [
			[0, 0, 0],
			[4, 0, 0],
			[8, 0, 2.2]
		],
		widthM: 1.2,
		groundZ: 0
	});
	expect(bare.parts.map(({ slot }) => slot)).toEqual(['stairs']);
	expect(() =>
		createExternalStairObject({
			id: 'vertical',
			points: [
				[0, 0, 0],
				[0, 0, 3]
			],
			widthM: 1,
			groundZ: 0
		})
	).toThrow(RangeError);
});
