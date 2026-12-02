import { defineChoice, defineInput, resolveInput, type InputValues } from '$lib/core/params';
import { Random, uint32Limit } from '$lib/core/random';
import { defaultStoreyHeightM } from '$lib/domain/cell-space';
import { displayLevels, type DisplayLevel } from '$lib/scene/focus';
import type { InspectorControl, InspectorGroup, InspectorParameter } from '$lib/ui/inspector';
import type { DemoSession } from '../_inspector/session.svelte';
import { dissectionModes, massingVariants } from './massing';
import { parcelShapes, type ParcelShape } from './parcels';
import { blockInputs } from './query';
import { styleNames } from './sheets';
import { studies, readStudy } from './studies';
import court from './presets/court';
import setback from './presets/setback';
import frame from './presets/frame';
import envelope from './presets/envelope';
import comparison from './presets/comparison';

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

const sheetItems = [
	{ value: 'one', label: 'One house' },
	{ value: 'styles', label: 'All styles' },
	{ value: 'shapes', label: 'All parcels' },
	{ value: 'levels', label: 'Display levels' },
	{ value: 'inputs', label: 'Height × complexity' },
	{ value: 'massing', label: 'Massing operators' },
	...Object.entries(studies).map(([value, { label }]) => ({ value, label })),
	{ value: 'town', label: 'Town' },
	{ value: 'style-shapes', label: 'Style × parcel' },
	{ value: 'style-levels', label: 'Style × display level' },
	{ value: 'style-inputs', label: 'Style × block inputs' }
];

const fill = defineChoice({
	label: 'Fill',
	default: 'normal',
	options: [
		{ value: 'normal', label: 'Solid' },
		{ value: 'transparency', label: 'Transparency' }
	]
});

export const architectureSchema = defineInput({
	sheet: {
		...defineChoice({ label: 'Show', default: 'one', options: sheetItems }),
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
		description: 'Parcel ring and street-facing edges.'
	},
	height: {
		...blockInputs.height,
		kind: 'number',
		default: 14,
		description: 'Requested height of the house.'
	},
	width: {
		...blockInputs.width,
		kind: 'number',
		default: 28,
		description: 'Requested width of the house.'
	},
	complexity: {
		...blockInputs.complexity,
		kind: 'number',
		default: 0.6,
		description: 'Shape complexity ratio.'
	},
	seed: {
		kind: 'number',
		label: 'Seed',
		unit: '',
		default: 3,
		min: 0,
		max: uint32Limit - 1,
		step: 1,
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
		...defineChoice({ label: 'Variant', default: 'baseline', options: massingVariants }),
		description: 'Applies setback, porosity or both to the fixed massing specimen.'
	},
	dissection: {
		...defineChoice({ label: 'Dissection', default: 'assembled', options: dissectionModes }),
		description: 'Displays the assembled geometry, exploded storeys or a section.'
	},
	gap: {
		kind: 'number',
		label: 'Storey gap',
		unit: 'm',
		min: 0,
		max: defaultStoreyHeightM,
		step: 0.25,
		default: defaultStoreyHeightM / 2,
		description: 'Adds vertical separation between storeys in Explode.'
	},
	cut: {
		kind: 'number',
		label: 'Cut depth',
		unit: '%',
		min: 0,
		max: 100,
		step: 5,
		default: 55,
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

export type ArchitectureInput = InputValues<typeof architectureSchema>;
export const parameters: readonly InspectorParameter[] = Object.entries(architectureSchema).map(
	([id, field]) => ({ id, ...field })
);

export const architecturePresets = {
	court: { label: 'Court house', input: resolveInput(architectureSchema), run: court },
	setback: {
		label: 'Setback',
		input: resolveInput(architectureSchema, { sheet: 'massing', variant: 'setback' }),
		run: setback
	},
	frame: {
		label: 'Supported frame',
		input: resolveInput(architectureSchema, { sheet: 'frame' }),
		run: frame
	},
	envelope: {
		label: 'Spanned envelope',
		input: resolveInput(architectureSchema, { sheet: 'envelope' }),
		run: envelope
	},
	comparison: {
		label: 'Parcel comparison',
		input: resolveInput(architectureSchema, { sheet: 'shapes' }),
		run: comparison
	}
};

function visibleControls(input: ArchitectureInput): readonly (keyof ArchitectureInput)[] {
	const { sheet } = input;
	if (sheet === 'massing')
		return [
			'sheet',
			'variant',
			'dissection',
			...(input.dissection === 'exploded'
				? (['gap'] as const)
				: input.dissection === 'section'
					? (['cut'] as const)
					: []),
			'massingFill',
			'style',
			'shape'
		];
	if (sheet === 'tubes') return ['sheet', 'tubeFill'];
	if (sheet === 'envelope') return ['sheet', 'sag'];
	if (readStudy(sheet)) return ['sheet'];
	return [
		'sheet',
		'style',
		...(sheet === 'town' ? (['block', 'styles', 'detail'] as const) : (['shape'] as const)),
		'level',
		'height',
		'width',
		'complexity'
	];
}

export function architectureGroups(
	session: DemoSession,
	setSheet: (value: string) => void
): readonly InspectorGroup[] {
	const input = resolveInput(architectureSchema, session.snapshot.input);
	const numeric = new Intl.NumberFormat('en', { maximumFractionDigits: 2, useGrouping: false });
	const change = (id: string, value: string | number | boolean) => {
		session.setInput({ ...input, [id]: value });
		if (id === 'sheet') setSheet(String(value));
	};
	const controls = visibleControls(input).flatMap((key): InspectorControl[] => {
		const field = architectureSchema[key];
		const metadata = { ...field, id: key };
		if (metadata.kind === 'number')
			return [
				{
					...metadata,
					value: Number(numeric.format(Number(input[key]))),
					commit: 'release',
					onChange: (value: string | number | boolean) => change(key, value)
				}
			];
		return [
			{
				...metadata,
				value: String(input[key]),
				onChange: (value: string | number | boolean) => change(key, value)
			}
		];
	});
	const seedAction =
		!readStudy(input.sheet) &&
		(input.sheet !== 'massing' ||
			massingVariants.some((variant) => variant.value === input.variant && variant.porosity));
	return [
		{
			id: 'house',
			label: 'Architecture',
			controls,
			actions: seedAction
				? [
						{
							id: 'new-seed',
							label: input.sheet === 'massing' ? 'New seed' : 'New house',
							onClick: () =>
								change(
									'seed',
									Math.floor(
										Random.create({ seed: input.seed }).derive('new-house').number() * uint32Limit
									)
								)
						}
					]
				: []
		}
	];
}
