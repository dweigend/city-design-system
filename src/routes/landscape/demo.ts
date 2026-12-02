import { resolveInput } from '$lib/core/params';
import type { InspectorGroup } from '$lib/ui/inspector';
import { createDemoSession, type DemoSession } from '../_inspector/session.svelte';
import type { Frame } from '../_inspector/types';
import {
	presetDefaults,
	readLandscapeQuery,
	terrainParameters,
	terrainSchema,
	viewParameter,
	type PresetId
} from './descriptor';
import meander from './presets/meander.ts?raw';
import overview from './presets/overview.ts?raw';
import relief from './presets/relief.ts?raw';
import sideLake from './presets/side-lake.ts?raw';
import { openValleyWorker } from './valley-client';
import type { TimedFrame } from './valley-job';

const sources = { overview, meander, relief, 'side-lake': sideLake };
const presetIds = Object.keys(sources) as PresetId[];

export const parameters = [...terrainParameters, viewParameter];
export const fit = { bearing: (28 * Math.PI) / 180, elevation: (39 * Math.PI) / 180, fill: 0.96 };

export function createLandscapeDemo(query: Pick<URLSearchParams, 'get'>) {
	const { input, view, preset: initialPreset } = readLandscapeQuery(query);
	const worker = openValleyWorker();
	const session = createDemoSession({
		schema: terrainSchema,
		presets: presetIds.map((id) => {
			const preset = presetDefaults[id];
			return {
				id,
				label: preset.label,
				input: id === initialPreset ? input : preset.input,
				view: id === initialPreset ? view : preset.view,
				source: sources[id]
			};
		}),
		initialView: view,
		initialPreset,
		initialFrame: { kind: 'frame', input, view, drawables: [], readings: [] },
		produce(input, signal, job) {
			const resolved = resolveInput(terrainSchema, input);
			// The session can only select IDs from the landscape preset list above.
			const id = job.kind === 'request' ? undefined : (job.preset.id as PresetId);
			const { revision } = job;
			if (id && (job.kind === 'preset' || presetDefaults[id].output === 'frame')) {
				return worker.request({ job: 'preset', preset: id, revision, input: resolved }, signal);
			}
			return worker.request({ job: 'standard', revision, input: resolved }, signal);
		}
	});
	return {
		session,
		start: () => session.selectPreset(initialPreset),
		close() {
			session.close();
			worker.close();
		}
	};
}

export function terrainGroups(session: DemoSession): readonly InspectorGroup[] {
	const { input } = session.snapshot;
	return [
		{
			id: 'terrain',
			label: 'Terrain',
			controls: terrainParameters.slice(1).map((field) => {
				// The slider uses decimal ticks; schema snapping can leave a floating-point tail.
				const digits = String(field.step).split('.')[1]?.length ?? 0;
				return {
					...field,
					value: Number(Number(input[field.id]).toFixed(digits)),
					onChange: (value: number) => session.setInput({ ...input, [field.id]: value })
				};
			})
		}
	];
}

export function terrainTelemetry(frame: Frame & Partial<Pick<TimedFrame, 'telemetry'>>) {
	return frame.telemetry;
}
