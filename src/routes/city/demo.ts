import { required } from '$lib/core/invariant';
import { createGui } from '$lib/core/gui';
import type { InputSchema } from '$lib/core/params';
import { Random } from '$lib/core/random';
import { readCitySeed, riverCityRecipe } from '$lib/world/city-site';
import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { createSessionTarget, rerollSeed } from '../_inspector/gui-adapter';
import { readPresetEntries } from '../_inspector/preset-path';
import type { createSession } from '../_inspector/session';
import type { Input } from '../_inspector/types';
import { readCityStep, type CityStep } from './city';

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
		const raw = query.get(key);
		let value: Input[string] | undefined;
		if (field.kind === 'choice')
			value = field.options.find((option) => String(option.value) === raw)?.value;
		else if (key === 'seed' && query.has(key)) value = readCitySeed(raw);
		else if (field.kind !== 'boolean') value = cityNumber(query, key);
		if (value !== undefined) values[key] = value;
	}
	const height = cityNumber(query, 'height');
	if (height !== undefined && values.storeys === undefined)
		values.storeys = height / (riverCityRecipe.levelHeightM / riverCityRecipe.storeysPerLevel);
	return values;
}

export function createCityDemo(
	query: CityQuery,
	manifest: readonly PresetMetadata[],
	onParameterEdit: () => void
) {
	const files = import.meta.glob<string>('./presets/[0-9]*-*.ts', {
		query: '?raw',
		import: 'default',
		eager: true
	});
	const sources = new Map(readPresetEntries(files));
	const labels = new Map(manifest.map(({ id, label }) => [id, label]));
	const steps = Object.entries(presetByStep).map(([value, id]) => ({
		value,
		label: required(labels.get(id), id)
	}));
	const requested = manifest.find(({ id }) => id === query.get('preset'));
	const preset = requested?.id ?? presetByStep[readCityStep(query.get('step'))];
	const values = readCityValues(
		query,
		Object.assign({}, ...manifest.map(({ inputs }) => inputs)) as InputSchema
	);
	const demo = createChapterDemo({
		chapter: 'city',
		manifest,
		sources,
		preset,
		values,
		view: query.get('view') === 'plan' ? 'plan' : 'iso'
	});
	const controls = createCityControls(demo.session, values, onParameterEdit);
	return {
		...controls,
		session: demo.session,
		steps,
		close: () => {
			controls.close();
			demo.close();
		}
	};
}

export function createCityControls(
	session: ReturnType<typeof createSession>,
	initialValues: Input,
	onParameterEdit: () => void
) {
	let values = { ...initialValues };
	const target = createSessionTarget(session, {
		id: 'city',
		label: 'Parameters',
		schema() {
			const { inputs } = session.snapshot;
			if (readStep() !== '01') return inputs;
			return Object.fromEntries(
				Object.entries(inputs).filter(([key]) => key !== 'storeys' && key !== 'complexity')
			);
		},
		write(patch, merged) {
			onParameterEdit();
			const { source, preset } = session.snapshot;
			if (source === preset.source && typeof patch.taper === 'number')
				session.setPresentationInput('taper', patch.taper);
			else session.setInput(merged);
		}
	});
	const gui = createGui(target, { omit: ['seed', 'city'] });
	function readStep() {
		const id = session.snapshot.preset.id;
		const step = Object.entries(presetByStep).find(([, preset]) => `city/${preset}` === id)?.[0];
		return readCityStep(step ?? null);
	}
	return {
		gui,
		readStep,
		rerollSeed: () =>
			rerollSeed(target, (seed) =>
				Math.floor(Random.create({ seed }).derive('new-city').number() * 2 ** 32)
			),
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
			session.selectPreset(session.snapshot.preset.id, (values = {}));
		},
		close: () => gui.delete()
	};
}
