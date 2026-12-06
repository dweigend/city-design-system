import { positionWorld, reference } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Drawable } from '../surface';

export function verticalTransform(vertical: Drawable['vertical']) {
	const scale = vertical?.scale ?? 1;
	return { scale, offset: (vertical?.pivot ?? 0) * (1 - scale) + (vertical?.offset ?? 0) };
}

// The inclusive half-space test keeps every point for a zero row.
const zero = /* Exact arithmetic: zero plane coefficients disable clipping. */ 0;
const unclipped = [zero, zero, zero, zero] as const;

export function sectionPlane(section: Drawable['section']) {
	if (!section) return unclipped;
	const { normal, constant } = section;
	const [x, y, z] = normal;
	const length = Math.hypot(x, y, z);
	if (!(length > 0 && Number.isFinite(length) && Number.isFinite(constant))) return unclipped;
	const distance = Math.fround(constant / length);
	if (Number.isFinite(distance))
		return [
			Math.fround(x / length),
			Math.fround(y / length),
			Math.fround(z / length),
			distance
		] as const;
	// Rescale all four coefficients together when normalizing by a tiny normal would overflow float32.
	const scale = Math.hypot(x, y, z, constant);
	if (!(scale > 0 && Number.isFinite(scale))) return unclipped;
	return [
		Math.fround(x / scale),
		Math.fround(y / scale),
		Math.fround(z / scale),
		Math.fround(constant / scale)
	] as const;
}

export function sectionMask(plane: Node<'vec4'>) {
	return positionWorld.dot(plane.xyz).add(plane.w).lessThanEqual(zero);
}

export function individualSectionMask() {
	return sectionMask(reference('userData.stageSection', 'vec4', null));
}

/** Column-major 4×4 matrix with identity XY and an affine transform along Z. */
export type PartTransform = ArrayLike<number>;

const verticalIdentity = /* Exact arithmetic: column-major 4×4 identity matrix. */ [
	1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1
] as const;

export function readPartTransform(matrix: PartTransform): NonNullable<Drawable['vertical']> {
	const scaleIndex = /* Exact arithmetic: third column, Z component. */ 10;
	const offsetIndex = /* Exact arithmetic: fourth column, Z component. */ 14;
	const scale = matrix[scaleIndex];
	const offset = matrix[offsetIndex];
	if (
		matrix.length !== verticalIdentity.length ||
		!Number.isFinite(Math.fround(scale)) ||
		Math.fround(scale) === 0 ||
		!Number.isFinite(Math.fround(offset)) ||
		verticalIdentity.some(
			(value, index) => index !== scaleIndex && index !== offsetIndex && matrix[index] !== value
		)
	)
		throw new RangeError(
			'Stage part transforms require identity XY and a finite affine Z transform'
		);
	return { scale, pivot: /* Exact arithmetic: the matrix scales about the origin. */ 0, offset };
}
