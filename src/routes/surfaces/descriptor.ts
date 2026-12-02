import { defineChoice, defineInput, resolveInput, type InputValues } from '$lib/core/params';
import { familyNames, surfaceLevels } from '$lib/domain/material';
import type { InspectorControl, InspectorGroup, InspectorParameter } from '$lib/ui/inspector';
import { specimenSettings } from '../../config/surface-specimens';
import type { DemoSession } from '../_inspector/session.svelte';
import { familyLabels, groundFamily, levelLabels, readControl, readSpecimen } from './controls';
import library from './presets/library';
import plates from './presets/plates';
import stripes from './presets/stripes';

const [moduleMin, moduleMax, moduleStep] = specimenSettings.moduleScaleBand;
const [seedMin, seedMax, seedStep] = specimenSettings.seedBand;

export const surfaceSchema = defineInput({
	specimen: {
		...defineChoice({
			label: 'Specimen',
			default: 'body',
			options: [
				{ value: 'body', label: 'Body' },
				{ value: 'board', label: 'Plates' }
			]
		}),
		description: 'Two-volume library or a board of material plates.'
	},
	body: {
		...defineChoice({
			label: 'Walls',
			default: 'board',
			options: familyNames.map((value) => ({ value, label: familyLabels[value] }))
		}),
		description: 'Shared wall material of the library volumes.'
	},
	level: {
		...defineChoice({
			label: 'Level',
			default: 'near',
			options: surfaceLevels.map((value) => ({ value, label: levelLabels[value] }))
		}),
		description: 'Detail level for openings, marks, grain and joints.'
	},
	transparency: {
		kind: 'boolean',
		label: 'Transparency',
		default: false,
		description: 'Display the same cladding with translucent fills.'
	},
	moduleScale: {
		kind: 'number',
		label: 'Pattern scale',
		default: 1,
		unit: '×',
		min: moduleMin,
		max: moduleMax,
		step: moduleStep,
		description: 'Scales the pattern module. The triangle budget can increase the applied scale.'
	},
	seed: {
		kind: 'number',
		label: 'Seed',
		default: 1,
		unit: '',
		min: seedMin,
		max: seedMax,
		step: seedStep,
		description: 'Selects the deterministic pattern variation.'
	},
	compareLevels: {
		kind: 'boolean',
		label: 'Compare levels',
		default: false,
		description: 'Use the level sequence from a capture URL or the Near, Mid and Pencil sequence.'
	}
});

export type SurfaceInput = InputValues<typeof surfaceSchema>;
export const parameters: readonly InspectorParameter[] = Object.entries(surfaceSchema).map(
	([id, field]) => ({ id, ...field })
);

export const surfacePresets = {
	library: { label: 'Library body', input: resolveInput(surfaceSchema), run: library },
	plates: {
		label: 'Material plates',
		input: resolveInput(surfaceSchema, { specimen: 'board' }),
		run: plates
	},
	stripes: {
		label: 'Stripe laminate',
		input: resolveInput(surfaceSchema, { body: 'stripe', moduleScale: 1.5 }),
		run: stripes
	}
};

export function readSurfaceQuery(query: Pick<URLSearchParams, 'get' | 'has'>) {
	const show = (query.get('show') ?? '')
		.split(',')
		.flatMap((value) => familyNames.find((family) => family === value) ?? []);
	const levels = (query.get('levels') ?? '')
		.split(',')
		.flatMap((value) => surfaceLevels.find((level) => level === value) ?? []);
	const zoom = (key: string) => {
		const value = Number(query.get(key));
		return query.has(key) && Number.isFinite(value) ? value : 1;
	};
	const specimen = readSpecimen(query);
	return {
		preset: specimen === 'board' ? 'plates' : 'library',
		input: resolveInput(surfaceSchema, {
			specimen,
			body: query.get('body'),
			level: query.get('level'),
			transparency: query.get('display') === 'transparency',
			moduleScale: readControl(query.get('module'), specimenSettings.moduleScaleBand),
			seed: readControl(query.get('seed'), specimenSettings.seedBand),
			compareLevels: levels.length > 0
		}),
		show,
		levels,
		boardFit: { zoom: zoom('zoom') },
		bodyFit: { zoom: zoom('bodyZoom') }
	} as const;
}

export function surfaceGroups(
	session: DemoSession,
	setSpecimen: (value: string) => void
): readonly InspectorGroup[] {
	const input = resolveInput(surfaceSchema, session.snapshot.input);
	const isBody = input.specimen === 'body';
	// The switch keeps its binding callback while the specimen and level controls change.
	const change = (id: string, value: string | number | boolean) => {
		const current = session.snapshot.input;
		session.setInput({
			...current,
			[id]: value,
			...(id === 'level' && current.specimen === 'board' ? { compareLevels: false } : {})
		});
		if (id === 'specimen') setSpecimen(String(value));
	};
	const visible = parameters.filter(({ id }) =>
		id === 'body' ? isBody : id === 'compareLevels' ? !isBody : true
	);
	return [
		{
			id: 'surface',
			label: 'Material',
			controls: visible.map((field): InspectorControl => {
				const { id } = field;
				const value = input[id as keyof SurfaceInput];
				if (field.kind === 'number')
					return {
						...field,
						value: Number(value),
						commit: 'release',
						onChange: (value: string | number | boolean) => change(id, value)
					};
				if (field.kind === 'boolean')
					return {
						...field,
						value: Boolean(value),
						onChange: (value: string | number | boolean) => change(id, value)
					};
				const options =
					id === 'body' && input.body !== groundFamily
						? field.options.filter(({ value }) => value !== groundFamily)
						: field.options;
				return {
					...field,
					options,
					value: String(value),
					onChange: (value: string | number | boolean) => change(id, value)
				};
			})
		}
	];
}
