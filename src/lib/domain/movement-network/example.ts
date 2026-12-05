import {
	createExternalStairObject,
	createMovementNetwork,
	createStairObject,
	createWalkwayObject,
	type MovementNode
} from './index';

/** Two garden entrances with a short direct path and a longer raised viewing path. */
export function movementExample() {
	const nodes: MovementNode[] = [
		{ id: 'west', position: [0, 0, 0], level: 'ground' },
		{ id: 'east', position: [8, 0, 0], level: 'ground' },
		{ id: 'lookout', position: [4, 2, 2], level: 1 }
	];
	return createMovementNetwork(nodes, [
		{ id: 'garden', kind: 'gravel', nodeIds: ['west', 'east'], cost: 8 },
		{ id: 'lookout-west', kind: 'steps', nodeIds: ['west', 'lookout'], cost: 6 },
		{ id: 'lookout-east', kind: 'steps', nodeIds: ['lookout', 'east'], cost: 6 }
	]);
}

/** A supported deck and stair built from the garden graph's resolved edges. */
export function example() {
	const { edges } = movementExample();
	const [deck] = edges;
	const stair = edges.find(({ kind }) => kind === 'steps');
	if (!stair) throw new Error('Missing garden stair');
	return {
		deck: createWalkwayObject({ ...deck, supports: [{ base: [0, 0, -2], top: [0, 0, 0] }] }),
		stair: createStairObject(stair)
	};
}

/** A 3 m external flight along a facade: ground run, 17 risers, an upper landing, a plinth and
 * a rail on the open left side. */
export function externalStairExample() {
	return createExternalStairObject({
		id: 'facade-stair',
		points: [
			[0, 0, 0],
			[2, 0, 0],
			[7.78, 0, 3],
			[10.18, 0, 3]
		],
		widthM: 1.6,
		groundZ: 0,
		plinth: true,
		rail: 'left'
	});
}
