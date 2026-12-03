import { defineChoice, resolveInput, type InputSchema } from '$lib/core/params';
import { uint32Limit } from '$lib/core/random';

const seeds = [1201, 1301, 1409, 7, 42, 314, 2718, 9001, 65535, 424242, 31337, 8086];

export const viewParameter = {
	id: 'view',
	description: 'Camera projection.',
	scope: 'view',
	...defineChoice({
		label: 'View',
		default: 'iso',
		options: [
			{ value: 'iso', label: 'Iso' },
			{ value: 'plan', label: 'Plan' }
		]
	})
} as const;

export function nextSeed(seed: number) {
	return seeds[(seeds.indexOf(seed) + 1) % seeds.length];
}

function readValue(field: InputSchema[string], raw: string) {
	if (field.kind === 'choice')
		return field.options.find(({ value }) => String(value) === raw)?.value;
	if (field.kind === 'boolean') return raw;
	const value = Number(raw);
	return Number.isFinite(value) ? value : undefined;
}

export function readLandscapeQuery(
	query: Pick<URLSearchParams, 'get'>,
	presets: readonly { id: string; inputs: InputSchema }[]
) {
	const defaultPreset = presets[0];
	const requested = presets.find(({ id }) => id === query.get('preset'));
	const sideLake = presets.find(({ id }) => id === 'side-lake');
	const shorthand =
		sideLake &&
		Number(query.get('seed')) === sideLake.inputs.seed.default &&
		Number(query.get('relief')) === sideLake.inputs.relief.default;
	const preset = requested ?? (shorthand ? sideLake : defaultPreset);
	const values = Object.fromEntries(
		Object.entries(preset.inputs).flatMap(([key, field]) => {
			const raw = query.get(key);
			if (!raw?.trim()) return [];
			const value = readValue(field, raw);
			if (value === undefined) return [];
			if (
				key === 'seed' &&
				(typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= uint32Limit)
			)
				return [];
			return [[key, value]];
		})
	);
	return {
		preset: preset.id,
		view: viewParameter.options.find(({ value }) => value === query.get('view'))?.value,
		values,
		input: resolveInput(preset.inputs, values)
	};
}
