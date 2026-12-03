import { Random, uint32Limit } from '$lib/core/random';
import {
	architectureSchema,
	massingVariants,
	sheetItems
} from '$lib/scene/architecture-projection';
import type { InspectorGroup } from '$lib/ui/inspector';
import { readGroups, readParameters } from '../_inspector/groups';
import type { DemoSession } from '../_inspector/session.svelte';
import { readSheet } from './demo';

const { houseSheet, ...fields } = architectureSchema;
const show = { ...houseSheet, id: 'sheet', options: sheetItems };
export const parameters = [show, ...readParameters(fields)];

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
