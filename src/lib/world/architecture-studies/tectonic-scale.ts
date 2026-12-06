import { defaults } from '../../../config/tectonic-studies';
import { Random } from '../../core/random';
import { bodyPlacementDefaults, worldBodyFrame } from '../../domain/module-body';
import { createTectonicSite, type Bay } from './tectonic-site';
import { runTectonic } from './tectonic-run';

const masks = /* Exact arithmetic: authored masks in integer carrier coordinates. */ {
	base: /* Exact arithmetic: integer topology of the tier mask. */ [
		[-1, -1],
		[0, -1],
		[1, -1],
		[-1, 0],
		[0, 0],
		[1, 0]
	],
	shaft: /* Exact arithmetic: integer topology of the tier mask. */ [
		[-1, -1],
		[0, -1],
		[-1, 0],
		[0, 0]
	],
	crown: /* Exact arithmetic: integer topology of the tier mask. */ [
		[0, 0],
		[0, -1]
	],
	ensembleBase: /* Exact arithmetic: integer topology of the tier mask. */ [
		[-2, -1],
		[2, -1]
	],
	ensembleShaft: /* Exact arithmetic: integer topology of the tier mask. */ [
		[1, -1],
		[1, 0]
	]
} as const satisfies Record<string, readonly Bay[]>;
const storeys = {
	flat: defaults.flatBands,
	ensemble: defaults.ensembleBands,
	tower: defaults.towerBands
};
const tierIds = ['podium', 'shaft', 'crown'] as const;

export const tectonicScales = Object.freeze(['flat', 'ensemble', 'tower'] as const);
export type TectonicScale = (typeof tectonicScales)[number];

/** Storey height override in metres. The same datum is used by all tiers and bearings. */
export type ThreeScaleParameters = Readonly<{ scale: TectonicScale; storeyM?: number }>;

export function readStudyStorey(seed: number, override?: number) {
	const random = Random.create({ seed }).derive('storey');
	return override ?? defaults.storeyM + defaults.storeyVariationM * random.number();
}

export function buildThreeScale(seed: number, { scale, storeyM }: ThreeScaleParameters) {
	if (!Object.hasOwn(storeys, scale)) throw new RangeError(`Unknown tectonic scale ${scale}`);
	const tiers = storeys[scale];
	const levels = tiers.reduce<number>((total, count) => total + count, 0);
	const carrier = createTectonicSite(seed, readStudyStorey(seed, storeyM), levels);
	const ensemble = scale === 'ensemble';
	const footprints = [
		[...masks.base, ...(ensemble ? masks.ensembleBase : [])],
		[...masks.shaft, ...(ensemble ? masks.ensembleShaft : [])],
		masks.crown
	];
	return runTectonic(seed, carrier, {
		heightBands: {
			bands: tierIds.map((id, i) => ({
				id,
				storeys: tiers[i],
				columns: footprints[i].map(carrier.column)
			}))
		},
		bodyFrames: tierIds.map((id) => ({
			...worldBodyFrame,
			frame: `${id}-frame`,
			parent: 'world',
			pivotM: worldBodyFrame.originM,
			offsetM: worldBodyFrame.originM
		})),
		bodyPlacements: tierIds.map((body) => ({
			...bodyPlacementDefaults,
			body,
			frame: `${body}-frame`
		}))
	});
}
