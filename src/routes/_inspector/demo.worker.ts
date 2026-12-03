import { createDemoRunner } from './demo-runner';
import type { DemoRun } from './demo-wire';
import { readPresetEntries } from './preset-path';

const presets = new Map(
	readPresetEntries(import.meta.glob(['../*/presets/[0-9]*-*.ts', '!../*/presets/*.test.ts']))
);
const run = createDemoRunner(
	async (preset) => {
		const load = presets.get(preset);
		if (!load) throw new Error(`Unknown preset "${preset}"`);
		return load();
	},
	async (source) => (await import('./edit-runtime')).loadPresetSource(source)
);

self.addEventListener(
	'message',
	({ ports: [port] }: MessageEvent) => {
		if (!port) return;
		const send = port.postMessage.bind(port);
		port.onmessage = async ({ data }: MessageEvent<DemoRun>) => {
			const { reply, transfer } = await run(
				data,
				(revision) => send({ loaded: revision }),
				(preview, transfer) => send({ preview }, transfer)
			);
			send(reply, transfer ?? []);
		};
	},
	{ once: true }
);
