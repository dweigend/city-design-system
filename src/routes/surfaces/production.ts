import { type CladObject, type Family, type SurfaceLevel, familyNames } from '$lib/domain/material';
import { existing, paintClad } from '$lib/scene/surface';
import { specimenSettings } from '../../config/surface-specimens';
import type { Frame } from '../_inspector/types';
import { createSampleBoard } from './board';
import { createSampleBody } from './body';
import { familyLabels, levelLabels } from './controls';
import type { SurfaceInput, readSurfaceQuery } from './descriptor';

type Specimen = Readonly<{ family: Family; level?: SurfaceLevel }>;

function entries(
	input: SurfaceInput,
	show: readonly Family[],
	levels: readonly SurfaceLevel[]
): Specimen[] {
	if (input.compareLevels)
		return (levels.length ? levels : (['near', 'mid', 'pencil'] as const)).map((level) => ({
			family: show[0] ?? 'stripe',
			level
		}));
	return (show.length ? show : familyNames).map((family) => ({ family }));
}

function plateLabel({ family, level }: Specimen) {
	return level ? `${familyLabels[family]} (${levelLabels[level]})` : familyLabels[family];
}

export function surfaceStage(input: SurfaceInput, query: ReturnType<typeof readSurfaceQuery>) {
	const isBody = input.specimen === 'body';
	return {
		fit: isBody ? query.bodyFit : query.boardFit,
		display: input.transparency ? 'transparency' : 'normal',
		label: isBody
			? `${familyLabels[input.body]} library model with a cantilevered reading room and flat roofs`
			: `Sample plates: ${entries(input, query.show, query.levels).map(plateLabel).join(', ')}`
	} as const;
}

export function createSurfaceProducer(query: ReturnType<typeof readSurfaceQuery>) {
	let cached: { key: string; clad: CladObject } | undefined;

	return (input: SurfaceInput): Frame => {
		const { specimen, body, seed, moduleScale, level } = input;
		const isBody = specimen === 'body';
		const plates = isBody ? [] : entries(input, query.show, query.levels);
		const options = { seed, moduleScale, level };
		const key = JSON.stringify([specimen, isBody ? body : plates, options]);
		if (cached?.key !== key) {
			const clad = isBody ? createSampleBody(body, options) : createSampleBoard(plates, options);
			cached = { key, clad };
		}
		const { clad } = cached;
		const budget = isBody
			? specimenSettings.bodyTriangleBudget
			: specimenSettings.plateTriangleBudget;
		return {
			kind: 'frame',
			input,
			drawables: paintClad(
				clad,
				surfaceStage(input, query).display,
				isBody ? undefined : { stand: existing.roof }
			),
			readings: [
				{
					id: 'triangles',
					label: isBody ? 'Body triangles' : 'All plate triangles',
					value: clad.triangles
				},
				...(!isBody
					? [
							{
								id: 'largest',
								label: 'Largest plate',
								value: Math.max(...clad.surfaces.map(({ triangles }) => triangles)),
								unit: 'triangles'
							},
							{ id: 'plates', label: 'Plates', value: plates.map(plateLabel).join(', ') }
						]
					: []),
				{
					id: 'budget',
					label: isBody ? 'Body budget' : 'Per-plate budget',
					value: budget,
					unit: 'triangles'
				}
			]
		};
	};
}
