import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { readPresetEntries } from '../_inspector/preset-path';
import type { Input } from '../_inspector/types';
import { sheetPresets } from './descriptor';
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
		capture: { camera, relief: initial.relief },
		values: {
			...Object.fromEntries(Object.entries(initial.setup).filter(([key]) => query.has(key))),
			...(query.has('sheet') ? { sheet: initial.sheet } : {}),
			...(query.has('block') ? { block: initial.block } : {}),
			...(query.has('styles') ? { styles: initial.styles } : {}),
			...(query.has('detail') ? { detail: initial.detail } : {})
		}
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
				sheet
			});
		}
	};
}
