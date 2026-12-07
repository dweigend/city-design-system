import type { Vec3 } from '$lib/core/geometry';
import type { PartTransform } from '$lib/scene/stage';
import type { StudySnapshot } from './study-wire';

/** An affine approximation of one edit on the last accepted body. Validation and seating
 * belong to the worker, which replaces this preview with the committed geometry. */
export function readStudyPreview(
	{ bounds, pivot, parentYaw, bodyYaw }: NonNullable<StudySnapshot['preview']>,
	parameter: string,
	from: number,
	to: number
): PartTransform {
	let a = 1,
		b = 0,
		c = 0,
		d = 1,
		z = 1;
	let x: number;
	let y: number;
	let offsetZ = 0;
	if (to === from) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
	if (parameter === 'yaw') {
		const yaw = ((to - from) * Math.PI) / 180;
		a = d = Math.cos(yaw);
		b = Math.sin(yaw);
		c = -b;
		[x, y] = about(pivot, a, b, c, d);
	} else if (parameter.startsWith('offset/')) {
		const angle = parentYaw + (parameter === 'offset/1' ? Math.PI / 2 : 0);
		x = (to - from) * Math.cos(angle);
		y = (to - from) * Math.sin(angle);
	} else {
		const center = bounds.min.map((value, i) => (value + bounds.max[i]) / 2) as unknown as Vec3;
		if (parameter === 'setbackM') {
			const ratio = (axis: number) => {
				const size = bounds.max[axis] - bounds.min[axis];
				return size ? Math.max(Number.EPSILON, (size - 2 * (to - from)) / size) : 1;
			};
			a = ratio(0);
			d = ratio(1);
		} else {
			const ratio = to / from;
			if (parameter === 'fill/2') z = ratio;
			else {
				const angle = bodyYaw + (parameter === 'fill/1' ? Math.PI / 2 : 0);
				const u = Math.cos(angle);
				const v = Math.sin(angle);
				a += (ratio - 1) * u * u;
				b = c = (ratio - 1) * u * v;
				d += (ratio - 1) * v * v;
			}
		}
		[x, y] = about(center, a, b, c, d);
		offsetZ = bounds.min[2] * (1 - z);
	}
	return Object.assign([a, b, 0, 0, c, d, 0, 0, 0, 0, z, 0, x, y, offsetZ, 1], {
		planar: true as const
	});
}

function about([x, y]: Vec3, a: number, b: number, c: number, d: number) {
	return [x - a * x - c * y, y - b * x - d * y];
}
