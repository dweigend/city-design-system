import { createChapterDemo, type PresetMetadata } from '../_inspector/chapter-demo.svelte';
import { readPresetEntries } from '../_inspector/preset-path';
import { readSurfaceQuery } from './descriptor';

const sources = new Map(
	readPresetEntries(
		import.meta.glob<string>('./presets/[0-9]*-*.ts', {
			query: '?raw',
			import: 'default',
			eager: true
		})
	)
);

export function createSurfaceDemo(
	search: Pick<URLSearchParams, 'get' | 'has'>,
	manifest: readonly PresetMetadata[]
) {
	const { preset, input, show, levels, zoom, bodyZoom } = readSurfaceQuery(search);
	const demo = createChapterDemo({
		chapter: 'surfaces',
		manifest,
		sources,
		preset,
		values: {
			...(search.has('body') ? { body: input.body } : {}),
			...(search.has('level') ? { level: input.level } : {}),
			...(search.has('display') ? { transparency: input.transparency } : {}),
			...(search.has('module') ? { moduleScale: input.moduleScale } : {}),
			...(search.has('seed') ? { seed: input.seed } : {}),
			...(levels.length ? { compareLevels: true } : {})
		},
		view: search.get('view') === 'plan' ? 'plan' : 'iso',
		capture: { show, levels, zoom, bodyZoom }
	});
	let body: string = input.body;
	let compareLevels = input.compareLevels;
	return {
		...demo,
		setSpecimen(value: string) {
			const { input } = demo.session.snapshot;
			if (typeof input.body === 'string') body = input.body;
			if (typeof input.compareLevels === 'boolean') compareLevels = input.compareLevels;
			const board = value === 'board';
			demo.session.selectPreset(board ? 'surfaces/plates' : 'surfaces/library', {
				...input,
				body,
				compareLevels
			});
		}
	};
}
