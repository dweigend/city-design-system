import { expect, test } from 'bun:test';
import { createMovementNetwork } from '../../../lib/domain/movement-network';
import { createEntranceFixture } from './fixture';
import { crossingDirection, entranceContext } from './view';

test('the route spans two house thresholds, climbs around a corner and crosses over open ground', () => {
	const { network, route, drawables } = createEntranceFixture('east-south');
	expect(route?.nodes).toEqual([
		'west',
		'stair-foot',
		'upper-landing',
		'crossing-end',
		'east-south'
	]);
	expect(route?.climbM).toBe(7);
	expect(route?.edges.map(({ id }) => id)).toEqual([
		'west-porch',
		'corner-stair',
		'upper-crossing',
		'east-approach'
	]);
	expect(route?.edges[0].points[0]).toEqual([-24, -6, 0]);
	expect(route?.edges[3].points.at(-1)).toEqual([18, -5, 7]);

	// The horizontal turn lies outside the south and east faces of the west house.
	expect(route?.edges[1].points).toEqual([
		[-24, -10, 0],
		[-12, -10, 3.5],
		[-12, -6, 3.5],
		[-12, 4, 7]
	]);
	expect(drawables.find(({ id }) => id === 'path-stairs')?.fillVisible).toBe(true);
	expect(route?.edges[2].points).toEqual([
		[-12, 4, 7],
		[10, 4, 7]
	]);
	expect(network.readRoute('lane-south', 'lane-north')).toBeDefined();
	expect(network.readRoute('west', 'lane-south')).toBeUndefined();
});

test('moving the east approach updates the walkable deck and disconnects the former door', () => {
	const before = createEntranceFixture('east-south');
	const after = createEntranceFixture('east-north');
	expect(before.network.readRoute('west', 'east-north')).toBeUndefined();
	expect(after.network.readRoute('west', 'east-south')).toBeUndefined();
	expect(after.route?.nodes.at(-1)).toBe('east-north');
	expect(after.route?.edges.at(-1)?.points.at(-1)).toEqual([18, 5, 7]);

	for (const [scene, y] of [
		[before, -5],
		[after, 5]
	] as const) {
		const deck = scene.drawables.find(({ id }) => id === 'path-walkways')?.shape;
		if (deck?.kind !== 'mesh') throw new Error('Expected a walkable deck mesh');
		const topEdge: number[] = [];
		for (let i = 0; i < deck.positions.length; i += 3) {
			const [x, u, z] = deck.positions.slice(i, i + 3);
			if (x === 18 && z === 7) topEdge.push(u);
		}
		expect(topEdge).toHaveLength(2);
		expect((topEdge[0] + topEdge[1]) / 2).toBeCloseTo(y);
		expect(scene.trace.drawables[0].strokeSegments?.slice(-3, -1)).toEqual([18, y]);
	}

	// Both doorways remain visible when the approach switches between them.
	for (const [id, y] of [
		['east-door/-5', -5],
		['east-door/5', 5]
	] as const) {
		const door = entranceContext.find((part) => part.id === id)?.shape;
		if (door?.kind !== 'box') throw new Error('Expected recessed door geometry');
		expect(door.center[1]).toBe(y);
		expect(door.center[2] - door.size[2] / 2).toBe(7);
	}
});

test('equal-length ground routes below the deck use the stable link ID order', () => {
	const { network } = createEntranceFixture('east-south');
	const east = network.edges.find(({ id }) => id === 'lane-east');
	const west = network.edges.find(({ id }) => id === 'lane-west');
	expect(east?.cost).toBeDefined();
	expect(east?.cost).toBe(west?.cost);
	expect(east?.lengthM).toBe(west?.lengthM);
	const reverse = createMovementNetwork([...network.nodes].reverse(), [...network.edges].reverse());
	for (const graph of [network, reverse]) {
		expect(graph.readRoute('lane-south', 'lane-north')?.edges.map(({ id }) => id)).toEqual([
			'lane-east'
		]);
	}
});

test('crossing chevrons point in the queried walking direction', () => {
	const { network, route } = createEntranceFixture('east-south');
	const [forward] = crossingDirection(route);
	const [backward] = crossingDirection(network.readRoute('east-south', 'west'));
	const tipX = 3;
	expect(forward.strokeSegments?.[tipX]).toBeGreaterThan(forward.strokeSegments?.[0] ?? 0);
	expect(backward.strokeSegments?.[tipX]).toBeLessThan(backward.strokeSegments?.[0] ?? 0);
});
