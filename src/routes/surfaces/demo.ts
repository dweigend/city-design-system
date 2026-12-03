import type { Drawable } from '$lib/scene/surface';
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

function sameShape(left: Drawable['shape'], right: Drawable['shape']) {
	if (left.kind === 'mesh' && right.kind === 'mesh')
		return (
			left.positions.length === right.positions.length &&
			left.indices.length === right.indices.length &&
			left.positions.every((value, i) => value === right.positions[i]) &&
			left.indices.every((value, i) => value === right.indices[i])
		);
	return JSON.stringify(left) === JSON.stringify(right);
}

export function createSurfaceDemo(
	search: Pick<URLSearchParams, 'get' | 'has'>,
	manifest: readonly PresetMetadata[]
) {
	const { preset, input, show, levels, bodyFit, boardFit } = readSurfaceQuery(search);
	let previous = new Map<string, Drawable['shape']>();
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
		context: { show, levels },
		readFrame(frame) {
			// The worker transfer copies shapes. Keep stage geometry for paint-only changes.
			const drawables = frame.drawables.map((drawable) => {
				const shape = previous.get(drawable.id);
				return shape && sameShape(shape, drawable.shape) ? { ...drawable, shape } : drawable;
			});
			previous = new Map(drawables.map(({ id, shape }) => [id, shape]));
			const fit = demo.session.snapshot.preset.id === 'surfaces/plates' ? boardFit : bodyFit;
			return {
				...frame,
				drawables,
				stage: frame.stage && { ...frame.stage, fit: { ...frame.stage.fit, ...fit } }
			};
		}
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
