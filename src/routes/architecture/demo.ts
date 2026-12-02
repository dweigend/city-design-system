import { resolveInput } from '$lib/core/params';
import { createDemoSession } from '../_inspector/session.svelte';
import { architecturePresets, architectureSchema } from './descriptor';
import { createArchitectureProducer } from './production';
import { readQuery } from './query';
import { readStudy } from './studies';
import court from './presets/court?raw';
import setback from './presets/setback?raw';
import frame from './presets/frame?raw';
import envelope from './presets/envelope?raw';
import comparison from './presets/comparison?raw';

const sources = { court, setback, frame, envelope, comparison };

export function createArchitectureDemo(query: Pick<URLSearchParams, 'get' | 'has'>) {
	const initial = readQuery(query);
	const input = resolveInput(architectureSchema, {
		...initial.setup,
		sheet: initial.sheet,
		block: initial.block,
		styles: initial.styles,
		detail: initial.detail
	});
	const initialPreset =
		input.sheet === 'frame' || input.sheet === 'envelope'
			? input.sheet
			: input.sheet === 'shapes'
				? 'comparison'
				: 'court';
	const { produce, initialFrame } = createArchitectureProducer(initial, query);
	const session = createDemoSession({
		schema: architectureSchema,
		includeSchema: true,
		presets: Object.entries(architecturePresets).map(([id, preset]) => ({
			id,
			label: preset.label,
			source: sources[id as keyof typeof sources],
			input: preset.input
		})),
		initialPreset,
		initialView: initial.view,
		initialFrame: initialFrame(input),
		produce(input, _signal, job) {
			const resolved = resolveInput(architectureSchema, input);
			if (job.kind !== 'preset') return produce(resolved);
			const preset = architecturePresets[job.preset.id as keyof typeof architecturePresets];
			return produce(
				resolveInput(architectureSchema, preset.run(resolved, architectureSchema).input)
			);
		}
	});
	return {
		session,
		start() {
			if (readStudy(input.sheet)) session.setInput(input);
		}
	};
}
