import { required } from '$lib/core/invariant';
import { resolveInput, type InputSchema } from '$lib/core/params';
import { openDemoWorker } from '../_inspector/demo-client';
import { readGroups } from '../_inspector/groups';
import { readPresetId } from '../_inspector/preset-path';
import { createDemoSession, type DemoSession } from '../_inspector/session.svelte';
import { readLandscapeQuery } from './descriptor';

const sourceModules = import.meta.glob<string>('./presets/*.ts', {
	query: '?raw',
	import: 'default',
	eager: true
});
const sources = new Map(
	Object.entries(sourceModules).map(([path, source]) => [readPresetId(path), source])
);

export const fit = { bearing: (28 * Math.PI) / 180, elevation: (39 * Math.PI) / 180, fill: 0.96 };

export function createLandscapeDemo(
	query: Pick<URLSearchParams, 'get'>,
	manifest: readonly { id: string; label: string; inputs: InputSchema }[]
) {
	const { input, view, values, preset: initialPreset } = readLandscapeQuery(query, manifest);
	const worker = openDemoWorker();
	const session = createDemoSession({
		schema: required(
			manifest.find(({ id }) => id === initialPreset),
			initialPreset
		).inputs,
		presets: manifest.map((preset) => ({
			...preset,
			id: `landscape/${preset.id}`,
			input: resolveInput(preset.inputs),
			source: required(sources.get(preset.id), preset.id)
		})),
		initialView: 'iso',
		initialPreset: `landscape/${initialPreset}`,
		initialValues: values,
		initialFrame: { kind: 'frame', input, view, drawables: [], readings: [] },
		run: (job, signal) => worker.request(job, signal)
	});
	return {
		session,
		close() {
			session.close();
			worker.close();
		}
	};
}

export function terrainGroups(session: DemoSession) {
	const { input, inputs } = session.snapshot;
	return readGroups(
		inputs,
		input,
		(key, value) => session.setInput({ ...session.snapshot.input, [key]: value }),
		inputs.seed && (inputs.seed.kind ?? 'number') === 'number' ? ['seed'] : []
	);
}
