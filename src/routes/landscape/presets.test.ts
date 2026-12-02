import { expect, test } from 'bun:test';
import { runCode } from '../_inspector/code-client';
import { presetDefaults, terrainSchema, type PresetId } from './descriptor';
import { shippedPresets } from './shipped-presets';

for (const id of Object.keys(shippedPresets) as PresetId[]) {
	test(`${id} raw source matches the shipped preset through the disposable runner`, async () => {
		const source = await Bun.file(new URL(`./presets/${id}.ts`, import.meta.url)).text();
		const { input } = presetDefaults[id];
		const shipped = shippedPresets[id](input);
		const result = await runCode(
			{ source, input, schema: terrainSchema },
			new AbortController().signal
		);
		expect(result).toEqual({ ok: true, output: shipped });
	});
}

test('meander isolates the trunk and measures the longer bend', () => {
	const { input } = presetDefaults.meander;
	const first = shippedPresets.meander(input);
	const last = shippedPresets.meander({ ...input, sinuosity: 1.28 });
	expect(first.drawables.map(({ id }) => id)).toEqual(['meander']);
	expect(last.readings[0].value).toBeCloseTo(1.255, 3);
	expect(last.readings[1].value).toBeGreaterThan(first.readings[1].value);
});

test('relief preserves contour bands and omits the water mesh', () => {
	const { input } = presetDefaults.relief;
	const low = shippedPresets.relief({ ...input, relief: 0 });
	const high = shippedPresets.relief(input);
	expect(high.drawables.map(({ id }) => id)).toEqual([
		'ground',
		'earth',
		'limestone',
		'sandstone',
		'humus'
	]);
	expect(high.drawables[0].terrainField?.samples.length).toBeGreaterThan(0);
	expect(high.readings[0].value).toBeGreaterThan(low.readings[0].value);
	expect(low.readings[1]).toMatchObject({ value: 1, unit: 'm' });
	expect(high.readings[1]).toMatchObject({ value: 5, unit: 'm' });
});
