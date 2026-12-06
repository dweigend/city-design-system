import { displacement, sum, type Vec3 } from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import type { BodyModelGeometry } from './body-model';

export function prismBayAxis(
	rim: readonly Vec3[]
): BodyModelGeometry['openings'][number]['bayAxisM'] {
	const center = readLoopCenter(rim);
	return [center, sum(center, displacement(rim[0], rim[1]))];
}
