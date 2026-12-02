import { expect, test } from 'bun:test';
import { runCode } from '../_inspector/code-client';
import { architecturePresets, architectureSchema } from './descriptor';

for (const [id, { input, run }] of Object.entries(architecturePresets)) {
	test(`${id} source matches its shipped request in the disposable worker`, async () => {
		const source = await Bun.file(new URL(`./presets/${id}.ts`, import.meta.url)).text();
		const result = await runCode(
			{ source, input, schema: architectureSchema },
			new AbortController().signal
		);
		expect(result).toEqual({ ok: true, output: run(input) });
	});
}

test('sheet requests produce house, massing, frame, envelope and comparison measurements', async () => {
	const { createArchitectureProducer } = await import('./production');
	const { readQuery } = await import('./query');
	const query = new URLSearchParams();
	const { produce } = createArchitectureProducer(readQuery(query), query);
	for (const [id, metric] of [
		['court', 'Floor area'],
		['setback', 'Occupied storey cells'],
		['frame', 'Plug-in rooms'],
		['envelope', 'Surveyed canopy grips'],
		['comparison', 'Floor area']
	] as const) {
		const frame = await produce(architecturePresets[id].input);
		expect(frame.readings.map(({ label }) => label)).toContain(metric);
		expect(frame.drawables.length).toBeGreaterThan(0);
	}
});
