import type { Vec3 } from '../../core/geometry';
import { joinedRingFaces } from './physical-face';

/** The outward cap rings and side quads of a square bearing member, in stable face order. */
export function buildBearingSolid(body: string, a: readonly Vec3[], b: readonly Vec3[]) {
	const [bottom, top] = a[0][2] <= b[0][2] ? [a, b] : [b, a];
	const facesM = joinedRingFaces(bottom, top);
	const faceKeys = ['bottom', 'top', ...bottom.map((_, i) => `side/${i}`)];
	return { body, facesM, faceKeys };
}
