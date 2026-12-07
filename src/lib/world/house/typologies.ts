import { houseTypologyDefaults } from '../../../config/house';
import type { Vec2 } from '../../core/geometry';
import type { DressFillType } from '../../domain/house-dress';
import type { Typology, TypologyId } from './contract';
import { createTypologyPart } from './parts';

type StarterInput = Parameters<Typology>[0] &
	Readonly<{ depth: number; offsetM: Vec2; largeFill?: DressFillType }>;
type StarterTypology = (input: StarterInput) => ReturnType<Typology>;

const firstStory = /* Exact arithmetic: minimum built story count. */ 1;
const twoStories = /* Exact arithmetic: two occupied levels. */ 2;
const towerEndStories = /* Exact arithmetic: two base stories and one crown story. */ 3;

const courtyard: StarterTypology = ({ width, depth, stories, offsetM, random }) => {
	const [east, north] = offsetM;
	const offset = ([eastRatio, northRatio]: Vec2): Vec2 => [
		east + width * eastRatio,
		north + depth * northRatio
	];
	const {
		courtyardWingWidthRatio,
		courtyardWingDepthRatio,
		courtyardWestWingOffsetRatio,
		courtyardEastWingOffsetRatio,
		courtyardCoreOffsetRatio,
		courtyardCoreWidthRangeRatio: [min, max]
	} = houseTypologyDefaults;
	const wing = {
		type: 'box',
		role: 'wing',
		width: width * courtyardWingWidthRatio,
		depth: depth * courtyardWingDepthRatio
	} as const;
	return [
		createTypologyPart('mass', {
			...wing,
			stories: Math.min(stories, twoStories),
			offsetM: offset(courtyardWestWingOffsetRatio)
		}),
		createTypologyPart('mass', {
			...wing,
			stories,
			offsetM: offset(courtyardEastWingOffsetRatio)
		}),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			width: () => width * random.derive('core-1/width').number({ min, max }),
			depth: wing.depth,
			stories: Math.max(firstStory, stories - firstStory),
			offsetM: offset(courtyardCoreOffsetRatio)
		})
	];
};

const row: StarterTypology = ({ width, depth, stories, offsetM, random, largeFill }) => {
	const base = createTypologyPart('mass', {
		type: largeFill ?? 'box',
		role: 'base',
		width,
		depth,
		stories,
		offsetM
	});
	if (stories <= twoStories) return [base];
	const [min, max] = houseTypologyDefaults.rowSetbackRangeRatio;
	return [
		base,
		createTypologyPart('pose', {
			type: 'setback',
			on: 'base-1',
			stepM: () => Math.min(width, depth) * random.derive('base-1/setback').number({ min, max })
		})
	];
};

const tower: StarterTypology = ({ width, depth, stories, random, offsetM }) => {
	const [min, max] = houseTypologyDefaults.towerTwistRangeRad;
	return [
		createTypologyPart('mass', {
			type: 'box',
			role: 'base',
			width,
			depth,
			stories: twoStories,
			offsetM
		}),
		createTypologyPart('mass', {
			type: 'box',
			role: 'shaft',
			on: 'base-1',
			stories: Math.max(firstStory, stories - towerEndStories),
			depth: depth * houseTypologyDefaults.towerShaftDepthRatio
		}),
		createTypologyPart('pose', {
			type: 'twist',
			on: 'shaft-1',
			angle: () => random.derive('shaft-1/twist-angle').number({ min, max })
		}),
		createTypologyPart('mass', {
			type: 'round',
			role: 'crown',
			on: 'shaft-1',
			stories: firstStory
		}),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			through: ['base-1', 'shaft-1', 'crown-1']
		})
	];
};

const hall: StarterTypology = ({ width, depth, stories, offsetM, random, largeFill }) => {
	const hallDepth = depth * houseTypologyDefaults.hallDepthRatio;
	const flankDepth = depth - hallDepth;
	const [east, north] = offsetM;
	const [min, max] = houseTypologyDefaults.hallCoreWidthRangeRatio;
	const half = /* Exact arithmetic: distance from a center to an edge. */ 2;
	return [
		createTypologyPart('mass', {
			type: largeFill ?? 'chamfer',
			role: 'base',
			width,
			depth: hallDepth,
			stories,
			offsetM: [east, north - flankDepth / half]
		}),
		createTypologyPart('mass', {
			type: 'box',
			role: 'core',
			width: () => width * random.derive('core-1/width').number({ min, max }),
			depth: flankDepth,
			stories: firstStory,
			offsetM: [east, north + hallDepth / half]
		}),
		createTypologyPart('frame', { type: 'fanned-truss', on: 'base-1' })
	];
};

export const houseTypologies: Readonly<Record<TypologyId, StarterTypology>> = {
	courtyard,
	row,
	tower,
	hall
};
