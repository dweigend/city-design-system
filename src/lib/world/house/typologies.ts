import { houseTypologyDefaults } from '../../../config/house';
import type { Vec2 } from '../../core/geometry';
import type { Typology, TypologyId } from './contract';
import { createTypologyPart } from './parts';

type StarterInput = Parameters<Typology>[0] & Readonly<{ depth: number; offsetM: Vec2 }>;
type StarterTypology = (input: StarterInput) => ReturnType<Typology>;

const courtyard: StarterTypology = ({ width, depth, stories, offsetM }) => {
	const wingWidth = width * houseTypologyDefaults.courtyardWingWidthRatio;
	const [east, north] = offsetM;
	const gapFromCenter = (width - wingWidth) / 2;
	return [
		createTypologyPart('mass', {
			type: 'box',
			role: 'wing',
			width: wingWidth,
			depth,
			stories,
			offsetM: [east - gapFromCenter, north]
		}),
		createTypologyPart('mass', {
			type: 'box',
			role: 'wing',
			width: wingWidth,
			depth,
			stories,
			offsetM: [east + gapFromCenter, north]
		})
	];
};

const row: StarterTypology = ({ width, depth, stories, offsetM }) => [
	createTypologyPart('mass', { type: 'box', role: 'base', width, depth, stories, offsetM })
];

const tower: StarterTypology = ({ width, depth, stories, random, offsetM }) => {
	const [min, max] = houseTypologyDefaults.towerShaftWidthRangeRatio;
	return [
		createTypologyPart('mass', { type: 'box', role: 'base', width, depth, offsetM }),
		...(stories > 1
			? [
					createTypologyPart('mass', {
						type: 'box',
						role: 'shaft',
						on: 'base-1',
						stories: stories - 1,
						width: () => width * random.derive('shaft-1/width').number({ min, max }),
						depth: depth * houseTypologyDefaults.towerShaftDepthRatio
					})
				]
			: [])
	];
};

const hall: StarterTypology = ({ width, depth, stories, offsetM }) => [
	createTypologyPart('mass', { type: 'chamfer', role: 'base', width, depth, stories, offsetM })
];

export const houseTypologies: Readonly<Record<TypologyId, StarterTypology>> = {
	courtyard,
	row,
	tower,
	hall
};
