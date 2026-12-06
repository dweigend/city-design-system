import { positionWorld, reference } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Drawable } from '../surface';

type Planar = readonly [a: number, b: number, c: number, d: number, x: number, y: number];
const planars = new WeakMap<NonNullable<Drawable['vertical']>, Planar>();

export function hasPlanarTransform(vertical: Drawable['vertical']) {
	return vertical !== undefined && planars.has(vertical);
}

export function verticalTransform(vertical: Drawable['vertical']) {
	const scale = vertical?.scale ?? 1;
	return {
		scale,
		offset: (vertical?.pivot ?? 0) * (1 - scale) + (vertical?.offset ?? 0),
		planar: vertical && planars.get(vertical)
	};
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

/** Column-major 4×4 matrix with an affine Z transform. The planar flag also allows an
 * invertible XY transform for retained batched fills and strokes. */
export type PartTransform = ArrayLike<number> & { readonly planar?: true };

const verticalIdentity = /* Exact arithmetic: column-major 4×4 identity matrix. */ [
	1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1
] as const;

export function readPartTransform(matrix: PartTransform): NonNullable<Drawable['vertical']> {
	const scaleIndex = /* Exact arithmetic: third column, Z component. */ 10;
	const offsetIndex = /* Exact arithmetic: fourth column, Z component. */ 14;
	const scale = matrix[scaleIndex];
	const offset = matrix[offsetIndex];
	const xy = /* Exact arithmetic: matrix indices for the two XY rows and their translation. */ [
		0, 1, 4, 5, 12, 13
	] as const;
	const planar = matrix.planar
		? (xy.map((i) => Math.fround(matrix[i])) as unknown as Planar)
		: undefined;
	if (planar) {
		const [a, b, c, d] = planar;
		const determinant = Math.fround(a * d - b * c);
		if (
			!planar.every(Number.isFinite) ||
			!Number.isFinite(determinant) ||
			determinant <= 0 ||
			!Number.isFinite(Math.fround(1 / determinant))
		)
			throw new RangeError('Stage planar transforms require a finite, positive XY determinant');
	}
	if (
		matrix.length !== verticalIdentity.length ||
		!Number.isFinite(Math.fround(scale)) ||
		Math.fround(scale) === 0 ||
		!Number.isFinite(Math.fround(offset)) ||
		verticalIdentity.some(
			(value, index) =>
				index !== scaleIndex &&
				index !== offsetIndex &&
				!(planar && xy.some((component) => component === index)) &&
				matrix[index] !== value
		)
	)
		throw new RangeError(
			'Stage part transforms require identity XY and a finite affine Z transform'
		);
	const transform = {
		scale,
		pivot: /* Exact arithmetic: the matrix scales about the origin. */ 0,
		offset
	};
	if (planar) planars.set(transform, planar);
	return transform;
}
