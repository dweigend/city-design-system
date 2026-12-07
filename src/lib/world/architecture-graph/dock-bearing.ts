import {
	convexHull,
	dotProduct,
	measureOffsetDot,
	measurePolygon,
	type Vec2
} from '../../core/geometry';
import { readPortPoint } from '../../core/object';
import { clipToOutline } from '../../domain/material';
import { directBearingGapM, type ModulePort } from '../../domain/module-body';
import { spanStock } from '../../domain/module-connection';

/** Locates the seat on the core's final aperture where a short stock collar meets both sides. */
export function readDockContact(core: ModulePort, dock: ModulePort) {
	const { frame } = core;
	const tolerance = spanStock.toleranceM;
	if (
		core.role.facing !== 'side' ||
		dock.role.facing !== 'side' ||
		core.role.cell !== dock.role.across ||
		dock.role.cell !== core.role.across ||
		dotProduct(frame.normal, dock.frame.normal) > -1 + tolerance
	)
		return;
	const points = dock.aperture.map((point) => readPortPoint(dock.frame, point));
	const gaps = points.map((point) => measureOffsetDot(frame.normal, frame.origin, point));
	if (gaps.some((gap) => gap < -tolerance || gap > directBearingGapM)) return;
	const projected = points.map((point): Vec2 => [
		measureOffsetDot(frame.u, frame.origin, point),
		measureOffsetDot(frame.v, frame.origin, point)
	]);
	const patch = clipToOutline(convexHull(projected), convexHull(core.aperture));
	const { area, centroid } = measurePolygon(patch);
	if (area <= tolerance ** 2 || !centroid) return;
	const contact = readPortPoint(frame, centroid);
	const throughM =
		measureOffsetDot(dock.frame.normal, contact, dock.frame.origin) /
		dotProduct(dock.frame.normal, frame.normal);
	return { contact, throughM };
}
