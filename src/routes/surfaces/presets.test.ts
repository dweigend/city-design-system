import { expect, test } from 'bun:test';
import { runCode } from '../_inspector/code-client';
import { surfacePresets, surfaceSchema } from './descriptor';

for (const [id, { input, run }] of Object.entries(surfacePresets)) {
	test(`${id} source matches its shipped request in the disposable worker`, async () => {
		const source = await Bun.file(new URL(`./presets/${id}.ts`, import.meta.url)).text();
		const result = await runCode(
			{ source, input, schema: surfaceSchema },
			new AbortController().signal
		);
		expect(result).toEqual({ ok: true, output: run(input) });
	});
}

test('the library body projects without a stand assignment', async () => {
	const { readSurfaceQuery } = await import('./descriptor');
	const { createSurfaceProducer } = await import('./production');
	const query = readSurfaceQuery(new URLSearchParams());
	const frame = createSurfaceProducer(query)(query.input);
	expect(frame.drawables.length).toBeGreaterThan(0);
	expect(frame.readings[0]).toMatchObject({ label: 'Body triangles' });
});

test('capture URLs keep plate order and display changes reuse cladding geometry', async () => {
	const { readSurfaceQuery } = await import('./descriptor');
	const { createSurfaceProducer } = await import('./production');
	const query = readSurfaceQuery(new URLSearchParams('show=stripe&levels=near,pencil&seed=42'));
	const produce = createSurfaceProducer(query);
	const solid = produce(query.input);
	const transparent = produce({ ...query.input, transparency: true });
	expect(solid.stage?.label).toBe(
		'Sample plates: Stripe laminate (Near), Stripe laminate (Pencil)'
	);
	expect(transparent.readings).toEqual(solid.readings);
	expect(transparent.drawables[0].shape).toBe(solid.drawables[0].shape);
});

test('surface readings record triangle changes as the plate and body specifications change', async () => {
	const { readSurfaceQuery } = await import('./descriptor');
	const { createSurfaceProducer } = await import('./production');
	const query = readSurfaceQuery(new URLSearchParams());
	const produce = createSurfaceProducer(query);
	const body = produce(surfacePresets.stripes.input);
	const cork = produce({ ...surfacePresets.stripes.input, body: 'cork' });
	expect(cork.readings[0].value).not.toBe(body.readings[0].value);

	const board = produce({ ...query.input, specimen: 'board' });
	const plain = produce({ ...query.input, specimen: 'board', level: 'plain' });
	expect(plain.readings[0]).toMatchObject({ label: 'All plate triangles' });
	expect(Number(plain.readings[0].value)).toBeLessThan(Number(board.readings[0].value));
});
