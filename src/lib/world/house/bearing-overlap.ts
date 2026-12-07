import { measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { clipToOutline } from '../../domain/material';
import { readBodyPatchTriangles, type ModulePort } from '../../domain/module-body';
import { spanStock } from '../../domain/module-connection';
import type { PlacedBody } from './body-state';

function readSeatTriangles(body: PlacedBody, port: ModulePort) {
	const patch = body.module.patches.find(({ id }) => id === port.socket);
	if (!patch) return [];
	return readBodyPatchTriangles(patch).map((triangle) => {
		const ring = triangle.map(([east, north]): Vec2 => [east, north]);
		return patch.normal[2] < 0 ? ring.toReversed() : ring;
	});
}

export function readCapContact(
	body: PlacedBody,
	seat: ModulePort,
	host: PlacedBody,
	bearing: ModulePort
): Vec3 | undefined {
	const tolerance = spanStock.toleranceM;
	if (Math.abs(seat.frame.origin[2] - bearing.frame.origin[2]) > tolerance) return;
	const seats = readSeatTriangles(body, seat);
	const supports = readSeatTriangles(host, bearing);
	for (const section of seats) {
		for (const support of supports) {
			const { area, centroid } = measurePolygon(clipToOutline(section, support));
			if (centroid && area > tolerance ** 2) return [...centroid, bearing.frame.origin[2]];
		}
	}
}
