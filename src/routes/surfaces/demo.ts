import { createGui, createObjectTarget } from '$lib/core/gui';
import { defineChoice, resolveInput } from '$lib/core/params';
import { familyNames, surfaceLevels } from '$lib/domain/material';
import { specimenSettings, surfaceSchema } from '$lib/scene/surface-specimens';
import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { createSessionTarget } from '../_inspector/gui-adapter';
import { readPresetEntries } from '../_inspector/preset-path';

export const specimenField = {
	...defineChoice({
		label: 'Specimen',
		default: 'body',
		options: [
			{ value: 'body', label: 'Body' },
			{ value: 'board', label: 'Plates' }
		]
	}),
	description: 'Two-volume library or a board of material plates.'
};

const specimenPresets = { body: 'library', board: 'plates' } as const;
const platesId = `surfaces/${specimenPresets.board}`;

/** Reads a shared URL's slider value, clamped to the same band as the on-page control. */
export function readControl(value: string | null, [min, max]: readonly [number, number, number]) {
	const number = value === null ? 1 : Number(value);
	return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : 1;
}

/** Resolves a capture URL to its requested specimen, including older board links. */
export function readSpecimen(query: Pick<URLSearchParams, 'get' | 'has'>): 'body' | 'board' {
	const specimen = query.get('specimen');
	if (specimen === 'body' || specimen === 'board') return specimen;
	return query.has('show') ||
		query.has('levels') ||
		(query.has('zoom') && !query.has('body') && !query.has('bodyZoom'))
		? 'board'
		: 'body';
}
function readSurfaceQuery(query: Pick<URLSearchParams, 'get' | 'has'>) {
	const selected = <T extends string>(key: string, choices: readonly T[]) =>
		(query.get(key) ?? '')
			.split(',')
			.flatMap((token) => choices.find((choice) => choice === token) ?? []);
	const show = selected('show', familyNames);
	const levels = selected('levels', surfaceLevels);
	const zoom = (key: string) => {
		const value = Number(query.get(key));
		return query.has(key) && Number.isFinite(Math.fround(value)) && value > 0 ? value : undefined;
	};
	const queryFields = {
		body: 'body',
		level: 'level',
		transparency: 'display',
		moduleScale: 'module',
		seed: 'seed'
	};
	const input = resolveInput(surfaceSchema, {
		body: query.get('body'),
		level: query.get('level'),
		transparency: query.get('display') === 'transparency',
		moduleScale: readControl(query.get('module'), specimenSettings.moduleScaleBand),
		seed: readControl(query.get('seed'), specimenSettings.seedBand),
		compareLevels: levels.length > 0
	});
	const values: Record<string, string | number | boolean> = {};
	for (const [field, key] of Object.entries(queryFields))
		if (query.has(key)) values[field] = input[field as keyof typeof queryFields];
	if (input.compareLevels) values.compareLevels = true;
	return {
		input,
		values,
		capture: { show, levels, zoom: zoom('zoom'), bodyZoom: zoom('bodyZoom') }
	};
}

export function createSurfaceDemo(
	search: Pick<URLSearchParams, 'get' | 'has'>,
	manifest: readonly PresetMetadata[],
	onSpecimenChange: (value: string) => void
) {
	const files = import.meta.glob<string>('./presets/[0-9]*-*.ts', {
		query: '?raw',
		import: 'default',
		eager: true
	});
	const sources = new Map(readPresetEntries(files));
	const initialSpecimen = readSpecimen(search);
	const { input, values, capture } = readSurfaceQuery(search);
	const demo = createChapterDemo({
		chapter: 'surfaces',
		manifest,
		sources,
		preset: specimenPresets[initialSpecimen],
		values,
		view: search.get('view') === 'plan' ? 'plan' : 'iso',
		capture
	});
	const { session } = demo;
	const target = createSessionTarget(session, {
		id: 'surface',
		label: 'Material',
		schema() {
			const { inputs, input } = session.snapshot;
			const body = inputs.body;
			if (body?.kind !== 'choice' || input.body === 'ground' || body.default === 'ground')
				return inputs;
			const options = body.options.filter(({ value }) => value !== 'ground');
			return { ...inputs, body: { ...body, options } };
		},
		write(patch, merged) {
			const { preset, inputs } = session.snapshot;
			const plates = preset.id === platesId && Object.hasOwn(inputs, 'compareLevels');
			session.setInput(
				plates && Object.hasOwn(patch, 'level') ? { ...merged, compareLevels: false } : merged
			);
		}
	});
	const specimen = createObjectTarget(
		{ specimen: specimenField },
		{ specimen: initialSpecimen },
		{ id: 'specimen', label: target.label }
	);
	const gui = createGui(specimen).add(target);
	gui.controller(specimen, 'specimen')?.onChange(setSpecimen);
	let body: string = input.body;
	let compareLevels = input.compareLevels;
	function setSpecimen(value: keyof typeof specimenPresets) {
		const { input } = session.snapshot;
		if (typeof input.body === 'string') body = input.body;
		if (typeof input.compareLevels === 'boolean') compareLevels = input.compareLevels;
		session.selectPreset(`surfaces/${specimenPresets[value]}`, { ...input, body, compareLevels });
		onSpecimenChange(value);
	}
	const syncSpecimen = () =>
		specimen.set({ specimen: session.snapshot.preset.id === platesId ? 'board' : 'body' });
	const unsubscribe = session.subscribe(syncSpecimen);
	syncSpecimen();
	return {
		session,
		gui,
		close() {
			unsubscribe();
			gui.delete();
			demo.close();
		}
	};
}
