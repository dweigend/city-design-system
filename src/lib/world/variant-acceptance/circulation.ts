import { bodyAlignment } from '../../domain/module-body';
import { displacement, dotProduct, type Vec3 } from '../../core/geometry';
import { readPortKey, readPortRef } from '../../domain/module-body';
import { faceKey, failed, near, type Measurements } from './context';
import { insideOrOn, plane } from './measurement-geometry';
import type { AcceptanceFailure, WalkablePort } from './types';

function meetsDoor(opening: Measurements['openings'][number], point: Vec3) {
	const { plane: host, rimM } = opening;
	return (
		opening.kind === 'door' &&
		host &&
		near(
			host.depth(point),
			/* Exact arithmetic: Signed plane distance is zero on the target. */ 0
		) &&
		near(point[2], Math.min(...rimM.map((vertex) => vertex[2]))) &&
		insideOrOn(host.project(point), rimM.map(host.project), bodyAlignment.positionToleranceM)
	);
}

function meetsDeck(face: Measurements['input']['geometry']['faces'][number], point: Vec3) {
	const deck = plane(face.outerM);
	if (
		deck.normal[2] <= 0 ||
		!near(deck.depth(point), /* Exact arithmetic: An upward normal has a positive Z component. */ 0)
	)
		return false;
	const uv = deck.project(point);
	return (
		insideOrOn(uv, face.outerM.map(deck.project), bodyAlignment.positionToleranceM) &&
		!face.holesM.some((hole) =>
			insideOrOn(
				uv,
				hole.map(deck.project),
				/* Exact arithmetic: A point on a hole edge has zero clearance. */ 0
			)
		)
	);
}

export function measureCirculation(context: Measurements) {
	const { input, openings, faces } = context;
	const doors = new Map(openings.map((opening) => [opening.id, opening]));
	const ports = new Map(input.geometry.ports.map((port) => [readPortKey(readPortRef(port)), port]));
	const targets = new Map(
		input.walkablePorts?.map(({ port, target }) => [readPortKey(port), target])
	);
	const failures: AcceptanceFailure[] = [];
	const landedDoors = new Set<string>();

	function meetsTarget(target: WalkablePort['target'], body: string, point: Vec3) {
		if ('door' in target) {
			const door = doors.get(target.door);
			return door?.host.body === body && meetsDoor(door, point);
		}
		const face = faces.get(faceKey(target.deck));
		return face?.parent === body && meetsDeck(face, point);
	}

	for (const link of input.geometry.links) {
		if (link.role === 'support') continue;
		const linkedDoors: string[] = [];
		let complete = true;
		for (const [index, endpoint] of link.ends.entries()) {
			const key = readPortKey(endpoint);
			const port = link.endPorts?.[index] ?? ports.get(key);
			const target = targets.get(key);
			const point = link.contactsM[index];
			const offset = port && displacement(port.frame.origin, point);
			if (
				!port ||
				!target ||
				!offset ||
				!near(
					dotProduct(offset, port.frame.normal),
					/* Exact arithmetic: Signed distance to the port plane is zero on contact. */ 0
				) ||
				!insideOrOn(
					[dotProduct(offset, port.frame.u), dotProduct(offset, port.frame.v)],
					port.aperture,
					bodyAlignment.positionToleranceM
				) ||
				!meetsTarget(target, endpoint.module, point)
			) {
				failures.push(
					failed('L7', [link.id, key], 'Circulation contact misses its door threshold or deck port')
				);
				complete = false;
			} else if ('door' in target) linkedDoors.push(target.door);
		}
		if (complete) for (const id of linkedDoors) landedDoors.add(id);
	}
	return { failures, landedDoors };
}
