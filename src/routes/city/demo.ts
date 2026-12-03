import { required } from '$lib/core/invariant';
import { type InputSchema } from '$lib/core/params';
import { readCitySeed, riverCityRecipe } from '$lib/world/city-site';
import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { readPresetEntries } from '../_inspector/preset-path';
import type { Input } from '../_inspector/types';
import { readCityStep, type CityStep } from './city';

const sources = new Map(
	readPresetEntries(
		import.meta.glob<string>('./presets/[0-9]*-*.ts', {
			query: '?raw',
			import: 'default',
			eager: true
		})
	)
);

const presetByStep = {
	'01': 'plan',
	'02': 'districts',
	'03': 'buildings',
	'04': 'lattice'
} as const;

type CityQuery = Pick<URLSearchParams, 'get' | 'has'>;

export function cityNumber(query: CityQuery, name: string) {
	const raw = query.get(name);
	if (!raw?.trim()) return undefined;
	const value = Number(raw);
	return Number.isFinite(value) ? value : undefined;
}

function readCityValues(query: CityQuery, inputs: InputSchema) {
	const values: Record<string, Input[string]> = {};
	for (const [key, field] of Object.entries(inputs)) {
		if (field.kind === 'choice') {
			const raw = query.get(key);
			const option = field.options.find(({ value }) => String(value) === raw);
			if (option) values[key] = option.value;
		} else if (key === 'seed' && query.has(key)) {
			values[key] = readCitySeed(query.get(key));
		} else if (field.kind !== 'boolean') {
			const value = cityNumber(query, key);
			if (value !== undefined) values[key] = value;
		}
	}
	const height = cityNumber(query, 'height');
	if (height !== undefined && values.storeys === undefined) {
		values.storeys = height / (riverCityRecipe.levelHeightM / riverCityRecipe.storeysPerLevel);
	}
	return values;
}

export function createCityDemo(query: CityQuery, manifest: readonly PresetMetadata[]) {
	const steps = Object.entries(presetByStep).map(([value, id]) => ({
		value,
		label: required(
			manifest.find((preset) => preset.id === id),
			id
		).label
	}));
	const requested = manifest.find(({ id }) => id === query.get('preset'));
	const preset = requested?.id ?? presetByStep[readCityStep(query.get('step'))];
	const inputs = Object.assign({}, ...manifest.map(({ inputs }) => inputs)) as InputSchema;
	let values = readCityValues(query, inputs);
	const demo = createChapterDemo({
		chapter: 'city',
		manifest,
		sources,
		preset,
		values,
		view: query.get('view') === 'plan' ? 'plan' : 'iso'
	});
	const { session } = demo;

	return {
		...demo,
		steps,
		readStep() {
			const id = session.snapshot.preset.id.slice('city/'.length);
			return readCityStep(
				Object.entries(presetByStep).find(([, preset]) => preset === id)?.[0] ?? null
			);
		},
		selectStep(this: void, step: string) {
			if (!Object.hasOwn(presetByStep, step)) return;
			const { input, inputs } = session.snapshot;
			// Carry stage settings between steps, including fields hidden in an intermediate step.
			values = { ...values };
			for (const [key, field] of Object.entries(inputs)) {
				if (Object.is(input[key], field.default)) delete values[key];
				else values[key] = input[key];
			}
			session.selectPreset(`city/${presetByStep[step as CityStep]}`, values);
		},
		reset() {
			values = {};
			session.selectPreset(session.snapshot.preset.id, values);
		}
	};
}
