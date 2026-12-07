import type { Vec3 } from '../../../lib/core/geometry';
import { mesh } from '../../../lib/core/mesh';
import type { MovementRoute } from '../../../lib/domain/movement-network';
import type { ViewFit } from '../../../lib/scene/stage';
import type { Drawable } from '../../../lib/scene/surface';
import { thresholds } from './fixture';

export const entranceFit: ViewFit = {
	bearing: -0.39,
	elevation: 0.6,
	fill: 0.88,
	focus: { min: [-32, -17, 0], max: [32, 17, 13] }
};

function slab(id: string, min: Vec3, max: Vec3, color: Drawable['color']): Drawable {
	const [x, y, z] = min;
	const [u, v, w] = max;
	return {
		id,
		shape: {
			kind: 'box',
			center: [(x + u) / 2, (y + v) / 2, (z + w) / 2],
			size: [u - x, v - y, w - z],
			rotation: 0
		},
		color,
		finish: 'matte'
	};
}

const wall = '--paper-3';
const recess = '--ink-3';
const halfDoorWidthM = 1.65;
const doorHeightM = 3;
const recessDepthM = 0.65;

function westHouse() {
	const [x, y, z] = thresholds.west;
	const left = x - halfDoorWidthM;
	const right = x + halfDoorWidthM;
	const back = y + recessDepthM;
	const lintel = z + doorHeightM;
	return [
		slab('west-house', [-30, back, 0], [-16, 6, 10], wall),
		slab('west-jamb-left', [-30, y, 0], [left, back, 10], wall),
		slab('west-jamb-right', [right, y, 0], [-16, back, 10], wall),
		slab('west-lintel', [left, y, lintel], [right, back, 10], wall),
		slab('west-door', [left, back - 0.05, z], [right, back, lintel], recess)
	];
}

function eastHouse() {
	const [x, south, z] = thresholds['east-south'];
	const [, north] = thresholds['east-north'];
	const back = x + recessDepthM;
	const lintel = z + doorHeightM;
	const ends = [
		-10,
		south - halfDoorWidthM,
		south + halfDoorWidthM,
		north - halfDoorWidthM,
		north + halfDoorWidthM,
		11
	];
	return [
		slab('east-house', [back, -10, 0], [31, 11, 13], wall),
		slab('east-sill', [x, -10, 0], [back, 11, z], wall),
		slab('east-lintel', [x, -10, lintel], [back, 11, 13], wall),
		...['south', 'center', 'north'].map((side, i) =>
			slab('east-jamb-' + side, [x, ends[2 * i], z], [back, ends[2 * i + 1], lintel], wall)
		),
		...[south, north].map((y) =>
			slab(
				'east-door/' + y,
				[back - 0.05, y - halfDoorWidthM, z],
				[back, y + halfDoorWidthM, lintel],
				recess
			)
		)
	];
}

export const entranceContext = [
	slab('ground', [-35, -19, -0.6], [35, 19, 0], '--paper-2'),
	...westHouse(),
	...eastHouse()
];

/** Places walking-direction chevrons along the upper crossing, following route traversal. */
export function crossingDirection(route: MovementRoute | undefined): Drawable[] {
	const index = route?.edges.findIndex(({ id }) => id === 'upper-crossing') ?? -1;
	if (!route || index < 0) return [];
	const { nodeIds, points } = route.edges[index];
	const [a, b] = nodeIds[0] === route.nodes[index] ? points : [...points].reverse();
	const direction = Math.sign(b[0] - a[0]);
	const [x, y, z] = a;
	const segments: number[] = [];
	const liftM = 0.28;
	const headLengthM = 1.25;
	const headHalfWidthM = 0.9;
	for (const fraction of [0.25, 0.5, 0.75]) {
		const tip = x + (b[0] - x) * fraction;
		const tail = tip - direction * headLengthM;
		segments.push(
			tail,
			y - headHalfWidthM,
			z + liftM,
			tip,
			y,
			z + liftM,
			tip,
			y,
			z + liftM,
			tail,
			y + headHalfWidthM,
			z + liftM
		);
	}
	const body = mesh();
	body.pier(a, z + liftM, 0.1);
	const shape = body.shape();
	return shape
		? [
				{
					id: 'walking-direction',
					shape,
					fillVisible: false,
					color: '--cat-business-5',
					finish: 'matte',
					stroke: { color: '--cat-business-5', width: 2, opacity: 1 },
					strokeSegments: segments
				}
			]
		: [];
}
