import { resolveInput } from '$lib/core/params';
import { createDemoSession } from '../_inspector/session.svelte';
import { readSurfaceQuery, surfacePresets, surfaceSchema } from './descriptor';
import { createSurfaceProducer } from './production';
import library from './presets/library?raw';
import plates from './presets/plates?raw';
import stripes from './presets/stripes?raw';

const sources = { library, plates, stripes };

export function createSurfaceDemo(search: Pick<URLSearchParams, 'get' | 'has'>) {
	const query = readSurfaceQuery(search);
	const view = search.get('view') === 'plan' ? 'plan' : 'iso';
	const produce = createSurfaceProducer(query);
	const presets = Object.entries(surfacePresets).map(([id, preset]) => ({
		id,
		label: preset.label,
		source: sources[id as keyof typeof sources],
		input: id === query.preset ? query.input : preset.input
	}));
	const session = createDemoSession({
		schema: surfaceSchema,
		presets,
		initialPreset: query.preset,
		initialView: view,
		initialFrame: produce(query.input),
		produce(input, _signal, job) {
			const resolved = resolveInput(surfaceSchema, input);
			if (job.kind !== 'preset') return produce(resolved);
			const preset = surfacePresets[job.preset.id as keyof typeof surfacePresets];
			return produce(resolveInput(surfaceSchema, preset.run(resolved).input));
		}
	});
	return { query, session };
}
