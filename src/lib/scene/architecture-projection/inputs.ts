import { defaults } from '../../../config/architecture-study';
import { defineChoice, defineInput, createBlockInputs } from '$lib/core/params';
import { uint32Limit } from '$lib/core/random';
import { defaultStoreyHeightM } from '$lib/domain/cell-space';
import { displayLevels, type DisplayLevel } from '$lib/scene/focus';
import { dissectionModes, massingVariants } from './massing';
import { parcelShapes, type ParcelShape } from './parcels';
import { styleNames } from './sheets';

const styleLabels = {
	neutral: 'Neutral',
	memphis: 'Memphis',
	archigram: 'Archigram',
	organic: 'Organic'
};
const levelLabels: Record<DisplayLevel, string> = {
	full: 'Full',
	silhouette: 'Block',
	pencil: 'Pencil',
	transparent: 'Transparent',
	hidden: 'Hidden'
};

const houseSheets = [
	{ value: 'one', label: 'One house' },
	{ value: 'styles', label: 'All styles' },
	{ value: 'shapes', label: 'All parcels' },
	{ value: 'levels', label: 'Display levels' },
	{ value: 'inputs', label: 'Height × complexity' },
	{ value: 'town', label: 'Town' },
	{ value: 'style-shapes', label: 'Style × parcel' },
	{ value: 'style-levels', label: 'Style × display level' },
	{ value: 'style-inputs', label: 'Style × block inputs' }
] as const;

export const sheetItems = [
	...houseSheets.slice(
		0,
		/* Exact arithmetic: construction sheets follow the five house comparisons. */ 5
	),
	{ value: 'massing', label: 'Massing operators' },
	{ value: 'docking', label: 'Face docking' },
	{ value: 'frame', label: 'Supported frame' },
	{ value: 'tubes', label: 'Elevated tubes' },
	{ value: 'envelope', label: 'Spanned envelope' },
	...houseSheets.slice(
		/* Exact arithmetic: the remaining views follow the construction sheets. */ 5
	)
] as const;

const blockInputs = createBlockInputs();
const fill = defineChoice({
	label: 'Fill',
	default: 'normal',
	options: [
		{ value: 'normal', label: 'Solid' },
		{ value: 'transparency', label: 'Transparency' }
	]
});

export const architectureSchema = defineInput({
	houseSheet: {
		...defineChoice({ label: 'Show', default: 'one', options: houseSheets }),
		description: 'Selects a single house, comparison, construction study or town.'
	},
	style: {
		...defineChoice({
			label: 'Style',
			default: 'memphis',
			options: styleNames.map((value) => ({ value, label: styleLabels[value] }))
		}),
		description: 'House grammar and cladding recipe.'
	},
	shape: {
		...defineChoice({
			label: 'Parcel',
			default: 'rectangle',
			options: (Object.keys(parcelShapes) as ParcelShape[]).map((value) => ({
				value,
				label: parcelShapes[value].label
			}))
		}),
		description: 'Parcel ring and lane-facing edges.'
	},
	height: {
		...blockInputs.height,
		kind: 'number',
		commit: 'release',
		default: defaults.houseHeightM,
		description: 'Requested height of the house.'
	},
	width: {
		...blockInputs.width,
		kind: 'number',
		commit: 'release',
		default: defaults.houseWidthM,
		description: 'Requested width of the house.'
	},
	complexity: {
		...blockInputs.complexity,
		kind: 'number',
		commit: 'release',
		default: defaults.houseComplexity,
		description: 'Shape complexity ratio.'
	},
	seed: {
		kind: 'number',
		commit: 'release',
		label: 'Seed',
		unit: '',
		default: defaults.houseSeed,
		min: /* Exact arithmetic: the relative lower bound is zero. */ 0,
		max: uint32Limit - 1,
		step: /* Exact arithmetic: a seed advances by whole integers. */ 1,
		description: 'Unsigned 32-bit seed for deterministic house choices.'
	},
	level: {
		...defineChoice({
			label: 'Display level',
			default: 'full',
			options: displayLevels.map((value) => ({ value, label: levelLabels[value] }))
		}),
		description: 'Controls geometric detail and surface treatment.'
	},
	variant: {
		...defineChoice({
			label: 'Variant',
			default: 'baseline',
			options: massingVariants.map(({ value, label }) => ({ value, label }))
		}),
		description: 'Applies setback, porosity or both to the fixed massing specimen.'
	},
	dissection: {
		...defineChoice({ label: 'Dissection', default: 'assembled', options: dissectionModes }),
		description: 'Displays the assembled geometry, exploded storeys or a section.'
	},
	gap: {
		kind: 'number',
		commit: 'release',
		label: 'Storey gap',
		unit: 'm',
		min: /* Exact arithmetic: the relative lower bound is zero. */ 0,
		max: defaultStoreyHeightM,
		step: defaults.dissectionGapStepM,
		default: defaultStoreyHeightM / 2,
		description: 'Adds vertical separation between storeys in Explode.'
	},
	cut: {
		kind: 'number',
		commit: 'release',
		label: 'Cut depth',
		unit: '%',
		min: /* Exact arithmetic: the relative lower bound is zero. */ 0,
		max: /* Exact arithmetic: a full section depth is one hundred percent. */ 100,
		step: defaults.dissectionCutStep,
		default: defaults.dissectionCut,
		description: 'Positions the section plane through the specimen.'
	},
	massingFill: { ...fill, description: 'Switches between solid and transparent massing fills.' },
	tubeFill: { ...fill, description: 'Switches between solid and transparent tube fills.' },
	sag: {
		...defineChoice({
			label: 'Membrane sag',
			default: 'surveyed',
			options: [
				{ value: 'flat', label: 'Zero sag' },
				{ value: 'surveyed', label: 'Default sag' },
				{ value: 'deep', label: 'Deeper sag' }
			]
		}),
		description: 'Compares the unlowered patch with the sagging membrane at the same grips.'
	},
	block: {
		...defineChoice({
			label: 'Block',
			default: 'block',
			options: [
				{ value: 'block', label: 'Perimeter block' },
				{ value: 'neighbour', label: 'Neighbouring block' },
				{ value: 'merged', label: 'Merged hall' },
				{ value: 'town', label: 'Two blocks and a hall' },
				{ value: 'all', label: 'Whole town' }
			]
		}),
		description: 'Selects which holdings the town sheet draws.'
	},
	styles: {
		...defineChoice({
			label: 'Styles',
			default: 'one',
			options: [
				{ value: 'one', label: 'One style' },
				{ value: 'mixed', label: 'One per block' }
			]
		}),
		description: 'Applies the selected style across the town or varies it by block.'
	},
	detail: {
		...defineChoice({
			label: 'Detail',
			default: 'salient',
			options: [
				{ value: 'salient', label: 'Salient' },
				{ value: 'plain', label: 'Plain' }
			]
		}),
		description: 'Selects salience-based detail or plain cladding for the town.'
	}
});
