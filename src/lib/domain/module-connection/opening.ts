import { displacement, dotProduct, type Vec3 } from '../../core/geometry';
import { hasDockAperture } from '../face-dock';
import type { ModulePort } from '../module-body';

/** Tests a world-space ring against the port's aperture in its own local frame. */
export function hasPortOpening(port: ModulePort, points: readonly Vec3[], toleranceM?: number) {
	return points.every((point) => {
		const local = displacement(port.frame.origin, point);
		return hasDockAperture(
			port.aperture,
			[dotProduct(local, port.frame.u), dotProduct(local, port.frame.v)],
			toleranceM
		);
	});
}
