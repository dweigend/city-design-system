import {
	bodyAlignment,
	moduleInsetM,
	readPortKey,
	readPortRef,
	type ModulePort
} from '../../domain/module-body';
import { displacement, dotProduct, type Vec3 } from '../../core/geometry';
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

function meetsThreshold(
	port: ModulePort,
	point: Vec3,
	{ edge, boundaryM }: Extract<WalkablePort['target'], { threshold: unknown }>['threshold']
) {
	const heights = boundaryM.map((vertex) => vertex[2]);
	const elevation = edge === 'top' ? Math.max(...heights) : Math.min(...heights);
	const apertureZ = port.aperture.map(
		([u, v]) => port.frame.origin[2] + u * port.frame.u[2] + v * port.frame.v[2]
	);
	const apertureEdgeZ = edge === 'top' ? Math.max(...apertureZ) : Math.min(...apertureZ);
	const offset = displacement(port.frame.origin, point);
	const u = dotProduct(offset, port.frame.u);
	const v = dotProduct(offset, port.frame.v);
	const apertureV = port.aperture.map(([, y]) => y);
	const edgeV = edge === 'top' ? Math.max(...apertureV) : Math.min(...apertureV);
	const insetBound = moduleInsetM + bodyAlignment.positionToleranceM;
	return (
		port.role.facing === 'side' &&
		near(point[2], elevation) &&
		Math.abs(point[2] - apertureEdgeZ) <= insetBound &&
		Math.abs(v - edgeV) <= insetBound &&
		insideOrOn([u, edgeV], port.aperture, bodyAlignment.positionToleranceM)
	);
}

function meetsPort(port: ModulePort, point: Vec3, target: WalkablePort['target']) {
	const offset = displacement(port.frame.origin, point);
	if (
		!near(
			dotProduct(offset, port.frame.normal),
			/* Exact arithmetic: Zero distance on the port plane. */ 0
		)
	)
		return false;
	if ('threshold' in target) return meetsThreshold(port, point, target.threshold);
	return insideOrOn(
		[dotProduct(offset, port.frame.u), dotProduct(offset, port.frame.v)],
		port.aperture,
		bodyAlignment.positionToleranceM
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
		if ('threshold' in target) return true;
		const face = faces.get(faceKey(target.deck));
		return face?.parent === body && meetsDeck(face, point);
	}

	function readLink(link: Measurements['input']['geometry']['links'][number]) {
		return link.ends.map((endpoint, index) => {
			const key = readPortKey(endpoint);
			const port = link.endPorts?.[index] ?? ports.get(key);
			const target = targets.get(key);
			const point = link.contactsM[index];
			if (
				!port ||
				!target ||
				!meetsPort(port, point, target) ||
				!meetsTarget(target, endpoint.module, point)
			)
				return {
					failure: failed(
						'L7',
						[link.id, key],
						'Circulation contact misses its door threshold or deck port'
					)
				};
			return { door: 'door' in target ? target.door : undefined };
		});
	}

	for (const link of input.geometry.links) {
		if (link.role === 'support') continue;
		const ends = readLink(link);
		const missed = ends.flatMap(({ failure }) => failure ?? []);
		failures.push(...missed);
		if (!missed.length) for (const { door } of ends) if (door) landedDoors.add(door);
	}
	return { failures, landedDoors };
}
