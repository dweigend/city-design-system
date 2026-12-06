import {
	isPointInsideSimpleRing,
	measurePointSegmentDistance,
	sum,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { createObjectPort, objectPortVersion } from '../../core/object';
import type { ModulePort } from '../../domain/module-body';
import { spanStock } from '../../domain/module-connection';
import type { StructureSite } from '../architecture-structure';

const down: Vec3 = /* Exact arithmetic: underside normal. */ [0, 0, -1];
const east: Vec3 = /* Exact arithmetic: world X basis. */ [1, 0, 0];
const north: Vec3 = /* Exact arithmetic: world Y basis. */ [0, 1, 0];
const south: Vec3 = /* Exact arithmetic: reverse Y basis. */ [0, -1, 0];
const halfWidth = spanStock.supportWidthM / /* Exact arithmetic: half width. */ 2;
const level = /* Exact arithmetic: one plane has zero vertical offset. */ 0;
const tolerance = spanStock.toleranceM;
const aperture: readonly Vec2[] = [
	[-halfWidth, -halfWidth],
	[halfWidth, -halfWidth],
	[halfWidth, halfWidth],
	[-halfWidth, halfWidth]
];

export function contactLoop(origin: Vec3) {
	return aperture.map(([x, y]) => sum(origin, [x, y, level]));
}

export function createSupportPort(
	owner: string,
	socket: string,
	cell: string | null,
	origin: Vec3,
	seat: boolean
): ModulePort {
	return createObjectPort({
		version: objectPortVersion,
		owner,
		socket,
		role: { cell, across: null, facing: seat ? 'floor' : 'roof' },
		frame: {
			origin,
			normal: seat ? down : /* Exact arithmetic: world vertical basis. */ [0, 0, 1],
			u: east,
			v: seat ? south : north
		},
		aperture
	});
}

function onGround(point: Vec3, loops: readonly (readonly Vec2[])[]) {
	const xy: Vec2 = [point[0], point[1]];
	return loops.some(
		(loop) =>
			isPointInsideSimpleRing(xy, loop) ||
			loop.some(
				(a, i) => measurePointSegmentDistance(xy, a, loop[(i + 1) % loop.length]) <= tolerance
			)
	);
}

export function groundBearing(id: string, top: Vec3, { site }: StructureSite) {
	const datum = site.lattice.datumZ;
	const nodes = new Set(
		site.lattice.nodes.flatMap(({ id, position, groundContact }) =>
			groundContact && Math.abs(position[2] - datum) <= tolerance ? [id] : []
		)
	);
	const floor = site.space.cells.flatMap(({ id, groundJoints, faces }) =>
		faces.flatMap(({ normal, loop }) =>
			normal[2] < 0 &&
			groundJoints.length > 0 &&
			groundJoints.every((joint) => nodes.has(joint)) &&
			loop.every((point) => Math.abs(point[2] - datum) <= tolerance)
				? [{ id, outline: loop.map(([x, y]): Vec2 => [x, y]) }]
				: []
		)
	);
	const contact: Vec3 = [top[0], top[1], datum];
	const patch = contactLoop(contact);
	const cell = floor.find(({ outline }) => onGround(contact, [outline]));
	if (
		!cell ||
		!patch.every((point) =>
			onGround(
				point,
				floor.map(({ outline }) => outline)
			)
		)
	)
		return;
	return { port: createSupportPort(id, 'ground', cell.id, contact, false), contact, ground: true };
}
