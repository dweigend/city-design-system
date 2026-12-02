import { resolveInput } from '$lib/core/params';
import { createDemoSession } from '../_inspector/session.svelte';
import { supplyPresets, supplySchema } from './descriptor';
import { createSupplyProducer } from './production';
import baseline from './presets/baseline?raw';
import buffered from './presets/buffered?raw';
import reuse from './presets/reuse?raw';
import recovery from './presets/recovery?raw';

const sources = { baseline, buffered, reuse, recovery };

export function createSupplyDemo(query: Pick<URLSearchParams, 'get' | 'has'>) {
	const initialPreset = query.get('picture') === 'reuse' ? 'reuse' : 'baseline';
	const input = supplyPresets[initialPreset].input;
	const produce = createSupplyProducer();
	return createDemoSession({
		schema: supplySchema,
		includeSchema: true,
		presets: Object.entries(supplyPresets).map(([id, preset]) => ({
			id,
			label: preset.label,
			input: preset.input,
			source: sources[id as keyof typeof sources]
		})),
		initialPreset,
		initialView: query.get('view') === 'plan' ? 'plan' : 'iso',
		initialFrame: produce(input),
		produce(input, _signal, job) {
			const resolved = resolveInput(supplySchema, input);
			if (job.kind !== 'preset') return produce(resolved);
			const preset = supplyPresets[job.preset.id as keyof typeof supplyPresets];
			return produce(resolveInput(supplySchema, preset.run(resolved, supplySchema).input));
		}
	});
}
