import { createGui } from '$lib/core/gui';
import { defineChoice, type InputSchema } from '$lib/core/params';
import { uint32Limit } from '$lib/core/random';
import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { createSessionTarget, rerollSeed } from '../_inspector/gui-adapter';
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
	const requested = presets.find(({ id }) => id === query.get('preset'));
	const seed = Number(query.get('seed'));
	const relief = Number(query.get('relief'));
	const shortcut = presets.find(
		({ id, inputs }) =>
			id === 'side-lake' && seed === inputs.seed.default && relief === inputs.relief.default
	);
	const preset = requested ?? shortcut ?? presets[0];
	const pairs: [string, string | number][] = [];
	for (const [key, field] of Object.entries(preset.inputs)) {
		const raw = query.get(key);
		if (!raw?.trim()) continue;
		const value = readValue(field, raw);
		if (value === undefined) continue;
		const seedValid =
			typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < uint32Limit;
		if (key !== 'seed' || seedValid) pairs.push([key, value]);
	}
	const view = viewParameter.options.find(({ value }) => value === query.get('view'))?.value;
	return { preset: preset.id, view, values: Object.fromEntries(pairs) };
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
	const demo = createChapterDemo({ chapter: 'landscape', manifest, sources, preset, values, view });
	const { session } = demo;
	const target = createSessionTarget(session, {
		id: 'terrain',
		label: 'Parameters',
		schema() {
			const { inputs } = session.snapshot;
			// The primary reroll replaces the numeric seed control.
			const { seed, ...fields } = inputs;
			return seed && (seed.kind ?? 'number') === 'number' ? fields : inputs;
		}
	});
	const gui = createGui(target);
	return {
		session,
		gui,
		rerollSeed: () => rerollSeed(target, (seed) => seeds[(seeds.indexOf(seed) + 1) % seeds.length]),
		close() {
			gui.delete();
			demo.close();
		}
	};
}
