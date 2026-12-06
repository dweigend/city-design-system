import { defaults } from '../../../config/subsurface';
import type { Vec3 } from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';

export function readUtilitySweep(route: readonly Vec3[], radius: number) {
	const sides = defaults.serviceRadialSegments;
	const { body: shape } = createSweptTube(route, { radius, radialSegments: sides });
	const stride = /* Exact arithmetic: three coordinates per vertex. */ 3;
	const rings = route.map((_, station) =>
		Array.from({ length: sides }, (_, vertex): Vec3 => {
			const i = (station * sides + vertex) * stride;
			return [shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]];
		})
	);
	return { shape, rings };
}
