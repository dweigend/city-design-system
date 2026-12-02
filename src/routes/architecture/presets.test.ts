import { expect, test } from 'bun:test';
import { runCode } from '../_inspector/code-client';
import { architecturePresets, architectureSchema } from './descriptor';

for (const [id, { input, run }] of Object.entries(architecturePresets)) {
	test(`${id} source matches its shipped request in the disposable worker`, async () => {
		const source = await Bun.file(new URL(`./presets/${id}.ts`, import.meta.url)).text();
		const result = await runCode(
			{ source, input, schema: architectureSchema, includeSchema: true },
			new AbortController().signal
		);
		expect(result).toEqual({ ok: true, output: run(input, architectureSchema) });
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

test('editing the setback request to baseline restores occupied storey cells', async () => {
	const { createArchitectureProducer } = await import('./production');
	const { readQuery } = await import('./query');
	const query = new URLSearchParams();
	const { produce } = createArchitectureProducer(readQuery(query), query);
	const { input } = architecturePresets.setback;
	const source = await Bun.file(new URL('./presets/setback.ts', import.meta.url)).text();
	const result = await runCode(
		{
			source: source.replace('{ ...input, variant }', "{ ...input, variant: 'baseline' }"),
			input,
			schema: architectureSchema,
			includeSchema: true
		},
		new AbortController().signal
	);
	if (!result.ok || result.output.kind !== 'request') throw new Error('Expected a preset request');
	const occupied = async (input: typeof architecturePresets.setback.input) =>
		(await produce(input)).readings.find(({ id }) => id === 'occupied-cells')?.value;
	const { resolveInput } = await import('$lib/core/params');
	expect(
		Number(await occupied(resolveInput(architectureSchema, result.output.input)))
	).toBeGreaterThan(Number(await occupied(input)));
});
