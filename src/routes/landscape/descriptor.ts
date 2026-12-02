import { defineChoice, defineInput, resolveInput, type InputValues } from '$lib/core/params';
import { uint32Limit } from '$lib/core/random';
import { valleyParams } from '$lib/domain/valley';
import type { View } from '$lib/scene/stage';
import type { InspectorParameter } from '$lib/ui/inspector';

const seeds = [1201, 1301, 1409, 7, 42, 314, 2718, 9001, 65535, 424242, 31337, 8086];

export const terrainSchema = defineInput({
	seed: { label: 'Seed', unit: '', default: seeds[0], min: 0, max: uint32Limit - 1, step: 1 },
	...valleyParams
});

export type ValleyRequest = InputValues<typeof terrainSchema>;

export const riverReadings = {
	valleyLength: { id: 'valley-length', label: 'Valley length', unit: 'km', precision: 3 },
	wetWidth: { id: 'median-river-width', label: 'Median river width', unit: 'm', precision: 0 }
} as const;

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
		] satisfies readonly { value: View; label: string }[]
	})
} as const;

export const terrainParameters = [
	{
		kind: 'number',
		id: 'seed',
		description: 'Seed for the deterministic catchment.',
		...terrainSchema.seed
	},
	{
		kind: 'number',
		id: 'sinuosity',
		description: 'Nominal channel length divided by the end-to-end distance of one meander.',
		...terrainSchema.sinuosity
	},
	{
		kind: 'number',
		id: 'relief',
		description: 'Uplift ratio for the valley slopes.',
		...terrainSchema.relief
	},
	{
		kind: 'number',
		id: 'runoff',
		description: 'Flow multiplier used to size and carve the channels.',
		...terrainSchema.runoff
	}
] as const satisfies readonly InspectorParameter[];

const overview = resolveInput(terrainSchema);
const sideLake = resolveInput(terrainSchema, { seed: 42, relief: 1 });

export const presetDefaults = {
	overview: {
		label: 'Valley overview',
		sceneLabel: 'River valley showing the floodplain, terraces and slopes',
		input: overview,
		view: 'iso',
		output: 'request'
	},
	meander: {
		label: 'River meander',
		sceneLabel: 'Isolated main river channel',
		input: overview,
		view: 'plan',
		output: 'frame'
	},
	relief: {
		label: 'Relief and contours',
		sceneLabel: 'Valley slopes and elevation contours',
		input: resolveInput(terrainSchema, { relief: 1 }),
		view: 'iso',
		output: 'frame'
	},
	'side-lake': {
		label: 'Tributary and side-lake',
		sceneLabel: 'River valley showing tributaries and a side-lake',
		input: sideLake,
		view: 'plan',
		output: 'request'
	}
} as const satisfies Record<
	string,
	{
		label: string;
		sceneLabel: string;
		input: ValleyRequest;
		view: View;
		output: 'request' | 'frame';
	}
>;

export type PresetId = keyof typeof presetDefaults;

export function nextSeed(seed: number) {
	return seeds[(seeds.indexOf(seed) + 1) % seeds.length];
}

export function readLandscapeQuery(query: Pick<URLSearchParams, 'get'>) {
	const input = resolveInput(
		terrainSchema,
		Object.fromEntries(
			terrainParameters.flatMap(({ id }) => {
				const raw = query.get(id);
				if (!raw?.trim()) return [];
				const value = Number(raw);
				if (!Number.isFinite(value)) return [];
				if (id === 'seed' && (!Number.isInteger(value) || value < 0 || value >= uint32Limit))
					return [];
				return [[id, value]];
			})
		)
	);
	return {
		input,
		view:
			viewParameter.options.find(({ value }) => value === query.get('view'))?.value ??
			viewParameter.default,
		preset:
			input.seed === sideLake.seed && input.relief === sideLake.relief ? 'side-lake' : 'overview'
	} as const;
}
