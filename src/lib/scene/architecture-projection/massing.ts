import { defaults } from '../../../config/architecture-study';
import { PlaceableObject } from '../../core/object';
import { createCellSpace, readStoreyElevation } from '../../domain/cell-space';
import {
	createHouseCourt,
	createHouseObject,
	houseStyles,
	type HouseStyleName
} from '../../domain/house-court';
import {
	createMassing,
	createMassingParts,
	createPorousMassing,
	createSetbackMassing
} from '../../domain/massing';
import { projectHouse } from '../house-projection';
import type { Drawable } from '../surface';
import { parcelShapes, type ParcelShape } from './parcels';

export const massingVariants = [
	{ value: 'baseline', label: 'Baseline', setback: false, porosity: false },
	{ value: 'setback', label: 'Setback', setback: true, porosity: false },
	{ value: 'porosity', label: 'Porosity', setback: false, porosity: true },
	{ value: 'combined', label: 'Setback + Porosity', setback: true, porosity: true }
] as const;

export type MassingVariant = (typeof massingVariants)[number];

export const dissectionModes = [
	{ value: 'assembled', label: 'Assembled' },
	{ value: 'exploded', label: 'Explode' },
	{ value: 'section', label: 'Section' }
] as const;

function storeyIndices(
	parts: ReturnType<typeof createMassingParts>,
	elevations: readonly number[]
) {
	const indices = new Map<string, number>();
	for (const { id, shape } of parts)
		if (shape.kind === 'prism') indices.set(id, elevations.indexOf(shape.base));
	return indices;
}

export function createMassingSpecimen(shape: ParcelShape, style: HouseStyleName, seed: number) {
	const styleRow = houseStyles[style];
	const space = createCellSpace(parcelShapes[shape].parcel);
	const house = createHouseCourt(
		space,
		{
			height: defaults.massingHeightM,
			width: defaults.massingWidthM,
			complexity: defaults.massingComplexity,
			seed
		},
		styleRow
	);
	const ground = createHouseObject(space, house, 'block', styleRow);
	const baseline = createMassing(house);
	const setback = createSetbackMassing(space, baseline, {
		startStorey: defaults.setbackStorey,
		depth: defaults.setbackDepth
	});
	const z = readStoreyElevation(space, house.storeys);
	const northings = parcelShapes[shape].parcel.corners.map(({ position }) => position[1]);
	return {
		space,
		seed,
		style,
		storeys: house.storeys,
		minY: Math.min(...northings),
		maxY: Math.max(...northings),
		ground,
		baseline,
		setback,
		points: space.cells.flatMap(({ quad }) =>
			quad.flatMap(([x, y]) => [[x, y, space.baseZ] as const, [x, y, z] as const])
		)
	};
}

export function projectMassing(
	specimen: ReturnType<typeof createMassingSpecimen>,
	variant: MassingVariant
) {
	const { space, ground, baseline, setback, seed } = specimen;
	const source = variant.setback ? setback : baseline;
	const cut = variant.porosity
		? createPorousMassing(space, source, { ratio: defaults.porosityRatio, seed })
		: undefined;
	const finalMassing = cut?.massing ?? source;
	const parts = createMassingParts(space, finalMassing);
	let terraces = 0;
	let passThroughs = 0;
	if (cut) {
		const highestByCell = new Map<string, number>();
		for (const run of finalMassing.runs)
			highestByCell.set(run.id, Math.max(highestByCell.get(run.id) ?? -Infinity, run.toStorey));
		for (const { cellId, storey } of cut.voids) {
			if ((highestByCell.get(cellId) ?? -Infinity) > storey) passThroughs++;
			else terraces++;
		}
	}
	const object = PlaceableObject.create({
		id: ground.id,
		footprint: ground.footprint,
		anchors: ground.anchors,
		slots: ground.slots,
		parts: [...ground.parts.filter(({ slot }) => slot !== 'mass'), ...parts]
	});
	return {
		drawables: projectHouse(object, 'full'),
		storeys: storeyIndices(parts, space.storeyElevationsM),
		measurements: [
			{ id: 'occupied-cells', label: 'Occupied storey cells', value: parts.length },
			{ id: 'terraces', label: 'Terraces', value: terraces },
			{ id: 'pass-throughs', label: 'Pass-through voids', value: passThroughs }
		]
	};
}

export function projectMassingCut(
	massing: ReturnType<typeof projectMassing>,
	{ gapM, cutY }: { gapM: number; cutY?: number }
): Drawable[] {
	if (!gapM && cutY === undefined) return massing.drawables;
	const section =
		cutY === undefined
			? undefined
			: {
					normal: /* Exact arithmetic: the section normal points south. */ [0, -1, 0] as const,
					constant: cutY
				};
	return massing.drawables.map((part) => {
		const storey = massing.storeys.get(part.id);
		if (storey === undefined) return part;
		return section
			? { ...part, section }
			: {
					...part,
					vertical: {
						scale: /* Exact arithmetic: exploded storeys retain their scale. */ 1,
						pivot: /* Exact arithmetic: the world origin is the unchanged scale pivot. */ 0,
						offset: storey * gapM
					}
				};
	});
}

/** Resolves the vertical gap and cut plane in meters, and fits the full specimen. */
export function readMassingCut(
	specimen: ReturnType<typeof createMassingSpecimen>,
	dissection: (typeof dissectionModes)[number]['value'],
	gap: number,
	cut: number
) {
	const gapM = dissection === 'exploded' ? gap : 0;
	const cutY =
		dissection === 'section'
			? specimen.minY +
				((specimen.maxY - specimen.minY) * cut) /
					/* Exact arithmetic: converts percent to a fraction. */ 100
			: undefined;
	const lift = (specimen.storeys - 1) * gapM;
	const points = lift
		? specimen.points.map(([x, y, z]) => [x, y, z === specimen.space.baseZ ? z : z + lift] as const)
		: specimen.points;
	return { gapM, cutY, points };
}
