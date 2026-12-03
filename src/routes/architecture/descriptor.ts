import { defineChoice } from '$lib/core/params';
import { Random, uint32Limit } from '$lib/core/random';
import { architectureSchema, massingVariants } from '$lib/scene/architecture-projection';
import type { InspectorGroup } from '$lib/ui/inspector';
import { readGroups, readParameters } from '../_inspector/groups';
import type { DemoSession } from '../_inspector/session.svelte';

export const sheetItems = [
	{ value: 'one', label: 'One house' },
	{ value: 'styles', label: 'All styles' },
	{ value: 'shapes', label: 'All parcels' },
	{ value: 'levels', label: 'Display levels' },
	{ value: 'inputs', label: 'Height × complexity' },
	{ value: 'massing', label: 'Massing operators' },
	{ value: 'docking', label: 'Face docking' },
	{ value: 'frame', label: 'Supported frame' },
	{ value: 'tubes', label: 'Elevated tubes' },
	{ value: 'envelope', label: 'Spanned envelope' },
	{ value: 'town', label: 'Town' },
	{ value: 'style-shapes', label: 'Style × parcel' },
	{ value: 'style-levels', label: 'Style × display level' },
	{ value: 'style-inputs', label: 'Style × block inputs' }
] as const;

export const sheetPresets: Readonly<Record<string, string>> = {
	massing: 'setback',
	shapes: 'comparison',
	frame: 'frame',
	envelope: 'envelope',
	docking: 'docking',
	tubes: 'tubes'
};

export function readSheet(preset: string, value: unknown): string {
	const name = preset.slice('architecture/'.length);
	if (name === 'court') return typeof value === 'string' ? value : 'one';
	return Object.keys(sheetPresets).find((sheet) => sheetPresets[sheet] === name) ?? 'one';
}

const show = {
	...defineChoice({ label: 'Show', default: 'one', options: sheetItems }),
	id: 'sheet',
	description: 'Selects a single house, comparison, construction study or town.'
};
export const parameters = [show, ...readParameters(architectureSchema)];

export function architectureGroups(
	session: DemoSession,
	setSheet: (value: string) => void
): readonly InspectorGroup[] {
	const { input, inputs, preset } = session.snapshot;
	const sheet = readSheet(preset.id, input.sheet);
	const change = (id: string, value: string | number | boolean) =>
		session.setInput({ ...session.snapshot.input, [id]: value });
	const exclude = ['sheet', 'seed'];
	if (sheet === 'town') exclude.push('shape');
	else exclude.push('block', 'styles', 'detail');
	if (input.dissection !== 'exploded') exclude.push('gap');
	if (input.dissection !== 'section') exclude.push('cut');
	const groups = readGroups(inputs, input, change, exclude);
	const controls = groups.find(({ id }) => id === 'Parameters')?.controls ?? [];
	const seedAction =
		(inputs.seed?.kind ?? 'number') === 'number' &&
		typeof input.seed === 'number' &&
		(sheet !== 'massing' ||
			massingVariants.some(({ value, porosity }) => value === input.variant && porosity));
	return [
		{
			id: 'house',
			label: 'Architecture',
			controls: [
				{ ...show, value: sheet, onChange: (value) => setSheet(String(value)) },
				...controls
			],
			actions: seedAction
				? [
						{
							id: 'new-seed',
							label: sheet === 'massing' ? 'New seed' : 'New house',
							onClick: () =>
								change(
									'seed',
									Math.floor(
										Random.create({ seed: Number(session.snapshot.input.seed) })
											.derive('new-house')
											.number() * uint32Limit
									)
								)
						}
					]
				: []
		},
		...groups.filter(({ id }) => id !== 'Parameters')
	];
}
