import { expect, test } from 'bun:test';
import { resolveInput } from '$lib/core/params';
import { runCode } from '../_inspector/code-client';
import { supplyPresets, supplySchema } from './descriptor';

for (const [id, { input, run }] of Object.entries(supplyPresets)) {
	test(`${id} source matches its shipped request in the disposable worker`, async () => {
		const source = await Bun.file(new URL(`./presets/${id}.ts`, import.meta.url)).text();
		const result = await runCode(
			{ source, input, schema: supplySchema, includeSchema: true },
			new AbortController().signal
		);
		expect(result).toEqual({ ok: true, output: run(input, supplySchema) });
	});
}

test('preset changes reuse cached illustration drawables on return', async () => {
	const { createSupplyProducer } = await import('./production');
	const produce = createSupplyProducer();
	const baseline = produce(supplyPresets.baseline.input);
	const wet = produce(supplyPresets.buffered.input);
	const reused = produce(supplyPresets.reuse.input);
	const rejected = produce(supplyPresets.recovery.input);
	expect(baseline.readings[0].value).toBe('Shortage');
	expect(wet.readings[0].value).toBe('Buffered');
	expect(reused.readings[0].value).toBe('component/bay-04');
	expect(rejected.readings[0].value).toBe('component/bay-09');
	expect(reused.stage?.label).toContain('component/bay-04 · 1,420 kg');
	expect(produce(supplyPresets.baseline.input).drawables).toBe(baseline.drawables);
	expect(produce(supplyPresets.reuse.input).drawables).toBe(reused.drawables);
});

test('editing wet retention to baseline makes the cistern overflow', async () => {
	const { createSupplyProducer } = await import('./production');
	const produce = createSupplyProducer();
	const { input } = supplyPresets.buffered;
	const source = await Bun.file(new URL('./presets/buffered.ts', import.meta.url)).text();
	const result = await runCode(
		{
			source: source.replace('{ ...input, measures }', "{ ...input, measures: 'baseline' }"),
			input,
			schema: supplySchema,
			includeSchema: true
		},
		new AbortController().signal
	);
	if (!result.ok || result.output.kind !== 'request') throw new Error('Expected a preset request');
	const cistern = (frame: ReturnType<typeof produce>) =>
		frame.readings.find(({ id }) => id === 'cistern')?.value;
	expect(cistern(produce(input))).toBe('Buffered');
	expect(cistern(produce(resolveInput(supplySchema, result.output.input)))).toBe('Overflowing');
});
