import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { Drawable } from '$lib/scene/surface';
import { resolveInput, type InputSchema } from '$lib/core/params';
import { openDemoWorker } from './demo-client';
import type { DemoCapture } from './demo-wire';
import { createDemoSession } from './session.svelte';
import type { Frame, Input, Preset } from './types';

export type PresetMetadata = Pick<Preset, 'id' | 'label'> & { inputs: InputSchema };

export function createChapterDemo(options: {
	chapter: string;
	manifest: readonly PresetMetadata[];
	sources: ReadonlyMap<string, string>;
	preset: string;
	values: Input;
	view?: Frame['view'];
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
	const { inputs: schema, id: initialPreset } = initial;
	const input = resolveInput(schema, initialValues);
	const session = createDemoSession({
		schema,
		presets,
		initialPreset,
		initialView: 'iso',
		initialValues,
		initialFrame: { kind: 'frame', input, view, drawables: [], readings: [] },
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
function sameNumbers(left: readonly number[], right: readonly number[]) {
	return left.length === right.length && left.every((value, i) => value === right[i]);
}
function sameShape(left: Drawable['shape'], right: Drawable['shape']) {
	if (left === right) return true;
	if (left.kind !== right.kind) return false;
	if (left.kind === 'mesh' && right.kind === 'mesh')
		return sameNumbers(left.positions, right.positions) && sameNumbers(left.indices, right.indices);
	return JSON.stringify(left) === JSON.stringify(right);
}

/** Retains equivalent geometry and framing points across successive worker replies. */
export function retainFrameShapes() {
	let points: NonNullable<Frame['stage']>['points'];
	let previous = new SvelteMap<string, Drawable['shape']>();
	return <T extends Frame>(frame: T): T => {
		const drawables = frame.drawables.map((drawable) => {
			const shape = previous.get(drawable.id);
			return shape && sameShape(shape, drawable.shape) ? { ...drawable, shape } : drawable;
		});
		previous = new SvelteMap(drawables.map(({ id, shape }) => [id, shape]));
		const { stage } = frame;
		const next = stage?.points;
		const old = points;
		if (
			stage &&
			next &&
			old &&
			next.length === old.length &&
			next.every((p, i) => sameNumbers(p, old[i]))
		)
			return { ...frame, drawables, stage: { ...stage, points: old } };
		points = next;
		return { ...frame, drawables };
	};
}

// The factory tracks URL and manifest changes; session work stays outside that dependency graph.
export function useChapterDemo<
	A extends unknown[],
	D extends { session: { start(): void }; close(): void }
>(create: (...args: A) => D, args: () => NoInfer<A>, onClose?: () => void) {
	const demo = $derived.by(() => {
		const values = args();
		return untrack(() => create(...values));
	});
	$effect(() => {
		const current = demo;
		untrack(() => current.session.start());
		return () => {
			current.close();
			onClose?.();
		};
	});
	return () => demo;
}
