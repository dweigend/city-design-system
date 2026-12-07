import { createGui } from '$lib/core/gui';
import { defineChoice, type InputSchema } from '$lib/core/params';
import { uint32Limit } from '$lib/core/random';
import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { createSessionTarget } from '../_inspector/gui-adapter';
import { readPresetEntries } from '../_inspector/preset-path';

export const fit = { bearing: (28 * Math.PI) / 180, elevation: (39 * Math.PI) / 180, fill: 0.96 };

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
		values
	};
}

export function createLandscapeDemo(
	query: Pick<URLSearchParams, 'get'>,
	manifest: readonly PresetMetadata[]
) {
	const files = import.meta.glob<string>('./presets/[0-9]*-*.ts', {
		query: '?raw',
		import: 'default',
		eager: true
	});
	const sources = new Map(readPresetEntries(files));
	const { preset, values, view } = readLandscapeQuery(query, manifest);
	const demo = createChapterDemo({
		chapter: 'landscape',
		manifest,
		sources,
		preset,
		values,
		view
	});
	const target = createSessionTarget(demo.session, { id: 'terrain', label: 'Parameters' });
	const gui = createGui({
		...target,
		schema() {
			const inputs = target.schema();
			// The primary reroll replaces the numeric seed control.
			if (!inputs.seed || (inputs.seed.kind ?? 'number') !== 'number') return inputs;
			const fields = { ...inputs };
			delete fields.seed;
			return fields;
		}
	});
	return {
		session: demo.session,
		gui,
		rerollSeed(this: void) {
			const seed = target.read().seed;
			if (typeof seed !== 'number') return;
			const next = seeds[(seeds.indexOf(seed) + 1) % seeds.length];
			target.set({ seed: next });
			const accepted = target.read().seed;
			return typeof accepted === 'number' ? accepted : undefined;
		},
		close() {
			gui.delete();
			demo.close();
		}
	};
}
