import type { Bounds3, Vec2, Vec3 } from '../../core/geometry';
import type { Part } from '../../core/object';
import { encodeKey } from '../../core/ref';
import {
	readFootprint,
	type BasementSpec,
	type FootingSpec,
	type buildBearingFoundation,
	type buildCulturalRemains
} from '../../domain/subsurface';

type BelowGradeSlot = 'basement' | 'foundation' | 'tunnel';

export function readBelowGradeBox(id: string, slot: BelowGradeSlot, { min, max }: Bounds3): Part {
	const center = min.map((v, axis) => (v + max[axis]) / 2) as unknown as Vec3;
	const size = max.map((v, axis) => v - min[axis]) as unknown as Vec3;
	return {
		id,
		slot,
		shape: {
			kind: 'box',
			center,
			size,
			rotation: /* Exact arithmetic: bounds are aligned to world axes. */ 0
		}
	};
}

function belowGradePart(
	id: string,
	slot: BelowGradeSlot,
	bounds: Bounds3,
	footprint?: readonly Vec2[]
): Part {
	if (!footprint) return readBelowGradeBox(id, slot, bounds);
	const { ring } = readFootprint(bounds, footprint);
	return {
		id,
		slot,
		shape: { kind: 'prism', polygon: ring, base: bounds.min[2], top: bounds.max[2] }
	};
}

export function readSiteParts(
	soil: readonly Part[],
	pads: readonly Omit<FootingSpec, 'terrainReliefM'>[],
	footings: readonly ReturnType<typeof buildBearingFoundation>[],
	basements: readonly BasementSpec[],
	remains: readonly NonNullable<ReturnType<typeof buildCulturalRemains>>[],
	services: readonly Part[]
) {
	return [
		...soil,
		...footings.map((item) =>
			belowGradePart(item.address, 'foundation', item.bounds, item.footprint)
		),
		...pads
			.filter(({ address }) => footings.some((f) => f.address === address && f.kind === 'pile'))
			.map(({ address, contact, footprint }) =>
				belowGradePart(encodeKey([address, 'pad']), 'foundation', contact, footprint)
			),
		...basements.map((item) =>
			belowGradePart(item.address, 'basement', item.bounds, item.footprint)
		),
		...remains.map((item) => readBelowGradeBox(item.address, 'foundation', item.bounds)),
		...services
	];
}
