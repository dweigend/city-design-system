import { required } from '../../../lib/core/invariant';
import type { Vec3 } from '../../../lib/core/geometry';
import {
	createMovementNetwork,
	type MovementLink,
	type MovementNode
} from '../../../lib/domain/movement-network';
import {
	projectMovement,
	projectMovementRoute,
	type MovementDrawing,
	type PathsFrame
} from '../../../lib/scene/paths-projection';

type Kind = 'lane' | 'stair' | 'walkway';

export const eastDoors = [
	{ value: 'east-south', label: 'South door' },
	{ value: 'east-north', label: 'North door' }
] as const;
export type EastDoor = (typeof eastDoors)[number]['value'];

const upperZ = 7;
const turn: Vec3 = [-12, -10, upperZ / 2];

export const thresholds = {
	west: [-24, -6, 0],
	'east-south': [18, -5, upperZ],
	'east-north': [18, 5, upperZ]
} as const satisfies Record<string, Vec3>;

const westDoor = { id: 'west', level: 'ground', position: thresholds.west } as const;
const stairFoot = { id: 'stair-foot', level: 'ground', position: [-24, -10, 0] } as const;
const upperLanding = { id: 'upper-landing', level: 1, position: [-12, 4, upperZ] } as const;
const crossingEnd = { id: 'crossing-end', level: 1, position: [10, 4, upperZ] } as const;
const laneSouth = { id: 'lane-south', level: 'ground', position: [0, -16, 0] } as const;
const laneNorth = { id: 'lane-north', level: 'ground', position: [0, 16, 0] } as const;

const frame: PathsFrame = {
	toLocal: (x, y) => [x, y],
	footprint: { width: 70, depth: 38 }
};
const drawings: Readonly<Record<Kind, MovementDrawing>> = {
	lane: 'trace',
	stair: 'stairs',
	walkway: 'deck'
};

function connect(
	id: string,
	kind: Kind,
	from: MovementNode,
	to: MovementNode,
	via: readonly Vec3[] = [],
	supports?: MovementLink<Kind>['supports']
): MovementLink<Kind> {
	const points = [from.position, ...via, to.position];
	const cost = points.slice(1).reduce((sum, [x, y, z], i) => {
		const [u, v, w] = points[i];
		return sum + Math.hypot(x - u, y - v, z - w);
	}, 0);
	return { id, kind, nodeIds: [from.id, to.id], cost, via, supports };
}

function bearing(position: Vec3) {
	return { base: [position[0], position[1], 0] as const, top: position };
}

/** Rebuilds the walking graph and its scene from the selected east-house threshold. */
export function createEntranceFixture(selected: EastDoor) {
	const doors = eastDoors.map(({ value }): MovementNode => ({
		id: value,
		level: 1,
		position: thresholds[value]
	}));
	const destination = required(
		doors.find(({ id }) => id === selected),
		'east-house entrance'
	);
	const doorLanding: Vec3 = [15, destination.position[1], upperZ];
	const network = createMovementNetwork(
		[westDoor, stairFoot, upperLanding, crossingEnd, laneSouth, laneNorth, ...doors],
		[
			connect('west-porch', 'walkway', westDoor, stairFoot),
			connect(
				'corner-stair',
				'stair',
				stairFoot,
				upperLanding,
				[turn, [-12, -6, upperZ / 2]],
				[bearing(turn), bearing(upperLanding.position)]
			),
			connect(
				'upper-crossing',
				'walkway',
				upperLanding,
				crossingEnd,
				[],
				[bearing(crossingEnd.position)]
			),
			connect('east-approach', 'walkway', crossingEnd, destination, [doorLanding]),
			connect('lane-west', 'lane', laneSouth, laneNorth, [
				[-2.5, -8, 0],
				[-2.5, 8, 0]
			]),
			connect('lane-east', 'lane', laneSouth, laneNorth, [
				[2.5, -8, 0],
				[2.5, 8, 0]
			])
		]
	);
	const drawing = projectMovement(network, drawings, frame);
	const groundStrokePx = 2;
	const drawables = drawing.drawables.map((part) =>
		part.id === 'ground-lanes' && part.stroke
			? { ...part, stroke: { ...part.stroke, width: groundStrokePx } }
			: part
	);
	const route = network.readRoute(westDoor.id, selected);
	const trace = projectMovementRoute(network, route, drawings, frame);
	return { network, drawables, route, trace };
}
