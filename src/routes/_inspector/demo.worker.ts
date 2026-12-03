import { createDemoRunner } from './demo-runner';
import type { DemoCommand } from './demo-wire';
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
		let active: { revision: number; controller: AbortController } | undefined;
		port.onmessage = async ({ data }: MessageEvent<DemoCommand>) => {
			if ('cancel' in data) {
				if (active?.revision === data.cancel) active.controller.abort();
				return;
			}
			const job = { revision: data.revision, controller: new AbortController() };
			active = job;
			const { reply, transfer } = await run(
				data,
				(revision) => send({ loaded: revision }),
				(preview, transfer) => send({ preview }, transfer),
				async () => {
					// Service queued port messages before resuming the detail generator.
					await new Promise<void>((resolve) => setTimeout(resolve, 0));
					job.controller.signal.throwIfAborted();
				}
			);
			active = undefined;
			send(reply, transfer ?? []);
		};
	},
	{ once: true }
);
