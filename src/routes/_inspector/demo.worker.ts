import { createDemoRunner } from './demo-runner';
import type { DemoRun } from './demo-wire';
import { readPresetId } from './preset-path';

const presets = new Map(
	Object.entries(import.meta.glob('../landscape/presets/*.ts')).map(([path, load]) => [
		readPresetId(path),
		load
	])
);
const run = createDemoRunner(
	async (preset) => {
		const load = presets.get(preset);
		if (!load) throw new Error(`Unknown preset "${preset}"`);
		return load();
	},
	async (source) => (await import('./edit-runtime')).loadPresetSource(source)
);

self.onmessage = async ({ data }: MessageEvent<DemoRun>) => {
	const { reply, transfer } = await run(data);
	self.postMessage(reply, { transfer });
};

self.postMessage({ ready: true });
