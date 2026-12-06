import type { SegmentAxis } from './obstacle-shapes';
import type { Part } from '../../core/object';
import type { buildSubsurfaceUtility } from './utilities';
import { readUtilitySweep } from './utility-sweep';

type SiteUtility = ReturnType<typeof buildSubsurfaceUtility>;

export function buildUtilityGeometry(item: SiteUtility): Part {
	if (item.kind === 'cistern') {
		const { min, max } = item.bounds;
		const polygon = [
			[min[0], min[1]],
			[max[0], min[1]],
			[max[0], max[1]],
			[min[0], max[1]]
		] as const;
		return {
			id: item.address,
			slot: 'tunnel',
			shape: { kind: 'prism', polygon, base: min[2], top: max[2] }
		};
	}
	return {
		id: item.address,
		slot: 'tunnel',
		shape: item.sweep
	};
}

export function readUtilityCutRings({ start, end, radiusM }: SegmentAxis) {
	const {
		rings: [first, last]
	} = readUtilitySweep([start, end], radiusM);
	return [first, last] as const;
}
