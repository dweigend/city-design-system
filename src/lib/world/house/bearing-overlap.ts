import {
	displacement,
	dotProduct,
	measurePolygon,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { readPortPoint, type PortFrame } from '../../core/object';
import { clipToOutline } from '../../domain/material';
import { readBodyPatchTriangles, type ModulePort } from '../../domain/module-body';
import { spanStock } from '../../domain/module-connection';
import type { PlacedBody } from './body-state';

function readContactTriangles(body: PlacedBody, port: ModulePort, frame: PortFrame) {
	const patch = body.module.patches.find(({ id }) => id === port.socket);
	if (!patch) return [];
	const offset = (point: Vec3) => displacement(frame.origin, point);
	if (
		patch.inset.some(
			(point) => Math.abs(dotProduct(offset(point), frame.normal)) > spanStock.toleranceM
		)
	)
		return [];
	const reverse = dotProduct(patch.normal, frame.normal) < 0;
	return readBodyPatchTriangles(patch).map((triangle) => {
		const ring = triangle.map((point): Vec2 => {
			const vector = offset(point);
			return [dotProduct(vector, frame.u), dotProduct(vector, frame.v)];
		});
		return reverse ? ring.toReversed() : ring;
	});
}

export function readMassContact(
	body: PlacedBody,
	seat: ModulePort,
	host: PlacedBody,
	bearing: ModulePort
): Vec3 | undefined {
	const toleranceM = spanStock.toleranceM;
	const frame = bearing.frame;
	if (dotProduct(seat.frame.normal, frame.normal) >= 0) return;
	const seats = readContactTriangles(body, seat, frame);
	const supports = readContactTriangles(host, bearing, frame);
	for (const section of seats) {
		for (const support of supports) {
			const { area, centroid } = measurePolygon(clipToOutline(section, support));
			if (centroid && area > toleranceM ** 2) return readPortPoint(frame, centroid);
		}
	}
}
