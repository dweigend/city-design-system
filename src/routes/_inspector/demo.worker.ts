import { createDemoRunner } from './demo-runner';
import type { DemoCommand } from './demo-wire';
import { readPresetModule } from './preset-modules.js';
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
	async (source) => {
		const [{ loadEditedModule }, { default: library }] = await Promise.all([
			import('./transpile'),
			import('virtual:preset-library')
		]);
		return loadEditedModule(source, async (key) =>
			library[`/src/lib/${readPresetModule(key)}/index.ts`]?.()
		);
	}
);
function connect({ ports: [port] }: MessageEvent) {
	if (!port) return;
	let active: { revision: number; controller: AbortController } | undefined;
	const loaded = (revision: number) => port.postMessage({ loaded: revision });
	port.onmessage = async ({ data }: MessageEvent<DemoCommand>) => {
		if ('cancel' in data) {
			if (active?.revision === data.cancel) active.controller.abort();
			return;
		}
		const controller = new AbortController();
		active = { revision: data.revision, controller };
		const publish: Parameters<typeof run>[2] = (preview, transfer) =>
			port.postMessage({ preview }, transfer);
		async function checkpoint() {
			// Service queued port messages before resuming the detail generator.
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
			controller.signal.throwIfAborted();
		}
		const { reply, transfer } = await run(data, loaded, publish, checkpoint);
		active = undefined;
		port.postMessage(reply, transfer ?? []);
	};
}
self.addEventListener('message', connect, { once: true });
