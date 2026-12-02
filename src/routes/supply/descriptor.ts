import { defineChoice, defineInput, resolveInput, type InputValues } from '$lib/core/params';
import type { InspectorControl, InspectorGroup, InspectorParameter } from '$lib/ui/inspector';
import type { DemoSession } from '../_inspector/session.svelte';
import { reuseOptions } from './reuse';
import baseline from './presets/baseline';
import buffered from './presets/buffered';
import reuse from './presets/reuse';
import recovery from './presets/recovery';

export const supplySchema = defineInput({
	picture: {
		...defineChoice({
			label: 'Picture',
			default: 'sponge',
			options: [
				{ value: 'sponge', label: 'Sponge city' },
				{ value: 'reuse', label: 'Component reuse' }
			]
		}),
		description: 'Selects the district or the component reuse yard.'
	},
	condition: {
		...defineChoice({
			label: 'Condition',
			default: 'dry',
			options: [
				{ value: 'dry', label: 'Dry' },
				{ value: 'wet', label: 'Wet' }
			]
		}),
		description: 'Selects the dry or wet district illustration.'
	},
	measures: {
		...defineChoice({
			label: 'Measures',
			default: 'baseline',
			options: [
				{ value: 'baseline', label: 'Without sponge city' },
				{ value: 'sponge', label: 'With sponge city' }
			]
		}),
		description:
			'Switches between bare roofs and a concrete swale or green roofs and a planted basin.'
	},
	transparency: {
		kind: 'boolean',
		label: 'Transparency',
		default: false,
		description: 'Makes the houses translucent to expose the water and power lines.'
	},
	step: {
		...defineChoice({ label: 'Reuse step', default: 'deconstruction', options: reuseOptions }),
		description: 'Selects the operation and condition of the precast bay.'
	}
});

export type SupplyInput = InputValues<typeof supplySchema>;
export const parameters: readonly InspectorParameter[] = Object.entries(supplySchema).map(
	([id, field]) => ({ id, ...field })
);

export const supplyPresets = {
	baseline: { label: 'Dry baseline', input: resolveInput(supplySchema), run: baseline },
	buffered: {
		label: 'Wet with retention',
		input: resolveInput(supplySchema, { condition: 'wet', measures: 'sponge' }),
		run: buffered
	},
	reuse: {
		label: 'Component reuse',
		input: resolveInput(supplySchema, { picture: 'reuse' }),
		run: reuse
	},
	recovery: {
		label: 'Material recovery',
		input: resolveInput(supplySchema, { picture: 'reuse', step: 'rejected' }),
		run: recovery
	}
};

export function supplyGroups(session: DemoSession): readonly InspectorGroup[] {
	const input = resolveInput(supplySchema, session.snapshot.input);
	const ids =
		input.picture === 'reuse'
			? ['picture', 'step']
			: ['picture', 'condition', 'measures', 'transparency'];
	return [
		{
			id: 'illustration',
			label: 'Illustration',
			controls: parameters.flatMap((field): InspectorControl[] => {
				const { id } = field;
				if (!ids.includes(id)) return [];
				const value = input[id as keyof SupplyInput];
				const set = (next: string | number | boolean) =>
					session.setInput({ ...session.snapshot.input, [id]: next });
				if (field.kind === 'choice') return [{ ...field, value: String(value), onChange: set }];
				if (field.kind === 'boolean') return [{ ...field, value: Boolean(value), onChange: set }];
				return [];
			})
		}
	];
}
