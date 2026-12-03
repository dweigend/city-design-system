import { resolveInput, type InputSchema } from '$lib/core/params';
import { openDemoWorker } from './demo-client';
import type { DemoCapture } from './demo-wire';
import { retainFrameShapes } from './frame-shapes';
import { createDemoSession } from './session.svelte';
import type { Frame, Input } from './types';

export type PresetMetadata = { id: string; label: string; inputs: InputSchema };

export function createChapterDemo(options: {
	chapter: string;
	manifest: readonly PresetMetadata[];
	sources: ReadonlyMap<string, string>;
	preset: string;
	values: Input;
	view: NonNullable<Frame['view']>;
	capture?: DemoCapture;
}) {
	const { chapter, manifest, sources, preset, values, view, capture } = options;
	const presets = manifest.map(({ id, inputs, label }) => {
		const source = sources.get(id);
		if (source === undefined) throw new RangeError(`Missing preset source "${id}"`);
		return { id: `${chapter}/${id}`, inputs, label, source, input: resolveInput(inputs) };
	});
	const initial = presets.find(({ id }) => id === `${chapter}/${preset}`);
	if (!initial) throw new RangeError(`Unknown preset "${preset}"`);
	const initialValues = Object.fromEntries(
		Object.entries(values).filter(([key]) => Object.hasOwn(initial.inputs, key))
	);
	const worker = openDemoWorker();
	const retainShapes = retainFrameShapes();
	const session = createDemoSession({
		schema: initial.inputs,
		presets,
		initialPreset: initial.id,
		initialView: 'iso',
		initialValues,
		initialFrame: {
			kind: 'frame',
			input: resolveInput(initial.inputs, initialValues),
			view,
			drawables: [],
			readings: []
		},
		async run(job, signal, preview) {
			const result = await worker.request({ ...job, capture }, signal, (frame) =>
				preview(retainShapes(frame))
			);
			return result.ok ? { ...result, frame: retainShapes(result.frame) } : result;
		}
	});
	return {
		session,
		close() {
			session.close();
			worker.close();
		}
	};
}
