import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { readPresetEntries } from '../_inspector/preset-path';
import type { Input } from '../_inspector/types';
import { readQuery } from './query';

const sources = new Map(
	readPresetEntries(
		import.meta.glob<string>('./presets/[0-9]*-*.ts', {
			query: '?raw',
			import: 'default',
			eager: true
		})
	)
);

const sheetPresets: Readonly<Record<string, string>> = {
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

export function createArchitectureDemo(
	query: Pick<URLSearchParams, 'get' | 'has'>,
	manifest: readonly PresetMetadata[]
) {
	const initial = readQuery(query);
	const camera = {
		...(query.has('bearing') ? { bearing: (initial.bearing * Math.PI) / 180 } : {}),
		...(query.has('elevation') ? { elevation: (initial.elevation * Math.PI) / 180 } : {})
	};
	const demo = createChapterDemo({
		chapter: 'architecture',
		manifest,
		sources,
		preset: sheetPresets[initial.sheet] ?? 'court',
		view: initial.view,
		context: { relief: initial.relief },
		values: {
			...Object.fromEntries(Object.entries(initial.setup).filter(([key]) => query.has(key))),
			...(query.has('sheet') ? { sheet: initial.sheet } : {}),
			...(query.has('block') ? { block: initial.block } : {}),
			...(query.has('styles') ? { styles: initial.styles } : {}),
			...(query.has('detail') ? { detail: initial.detail } : {}),
			...(initial.sheet === 'massing' ? { variant: 'baseline' } : {})
		},
		readFrame: (frame) => ({
			...frame,
			stage: frame.stage && { ...frame.stage, fit: { ...frame.stage.fit, ...camera } }
		})
	});
	let carried: Input = {
		...initial.setup,
		block: initial.block,
		styles: initial.styles,
		detail: initial.detail
	};
	return {
		...demo,
		setSheet(sheet: string) {
			carried = { ...carried, ...demo.session.snapshot.input };
			demo.session.selectPreset(`architecture/${sheetPresets[sheet] ?? 'court'}`, {
				...carried,
				sheet,
				variant: carried.variant ?? 'baseline'
			});
		}
	};
}
