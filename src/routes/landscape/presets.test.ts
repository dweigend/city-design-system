import { expect, test } from 'bun:test';
import { resolveInput } from '$lib/core/params';
import { createDemoRunner } from '../_inspector/demo-runner';
import { readPresetModule } from '../_inspector/preset-modules.js';
import { readPresetEntries } from '../_inspector/preset-path';
import { loadEditedModule } from '../_inspector/transpile';
import * as overview from './presets/1-overview';
import * as meander from './presets/2-meander';
import * as relief from './presets/3-relief';
import * as sideLake from './presets/4-side-lake';

const codeFormat = (await Bun.file(
	new URL('../../config/code-editor/format.json', import.meta.url)
).json()) as { codeTabSize: number; codeColumns: number };

const modules = {
	'1-overview': overview,
	'2-meander': meander,
	'3-relief': relief,
	'4-side-lake': sideLake
};

const importLibrary = async (path: string) => {
	if (!readPresetModule(path)) return;
	return import(path) as Promise<Record<string, unknown>>;
};

test('the preset registry skips non-preset paths', () => {
	expect(
		readPresetEntries({
			'../landscape/presets/1-overview.ts': 'overview',
			'../surfaces/presets/brick.ts': 'brick',
			'../other/presets/2-helper.test.ts': 'test',
			'../other/presets/3-district-2.ts': 'district'
		})
	).toEqual([
		['landscape/overview', 'overview'],
		['other/district-2', 'district']
	]);
});

test('preset import policy admits public worker-safe entries only', () => {
	expect(readPresetModule('$lib/domain/valley')).toBe('domain/valley');
	for (const specifier of [
		'$lib/scene/stage',
		'$lib/scene/house-projection',
		'$lib/ui/slider',
		'$lib/core/params/index',
		'../demo'
	]) {
		expect(readPresetModule(specifier)).toBeUndefined();
	}
});

test('the sidebar width matches the preset formatter', async () => {
	const css = await Bun.file(new URL('../../app.css', import.meta.url)).text();
	expect(css).toContain(`--code-columns: ${codeFormat.codeColumns};`);
});

for (const [id, module] of Object.entries(modules)) {
	test(`${id} source fits the editor and produces the same validated frame when linked`, async () => {
		const source = await Bun.file(new URL(`./presets/${id}.ts`, import.meta.url)).text();
		expect(Object.keys(module).sort()).toEqual(['default', 'inputs', 'label']);
		expect(source.split('\n')[1]).toStartWith('// Try: ');
		expect(source.match(/^\/\/ [1-4] \w+$/gm)).toEqual([
			'// 1 Imports',
			'// 2 Variables',
			'// 3 Inputs',
			'// 4 Visualization'
		]);
		for (const line of source.split('\n')) {
			expect(line.replaceAll('\t', ' '.repeat(codeFormat.codeTabSize)).length).toBeLessThanOrEqual(
				codeFormat.codeColumns
			);
		}
		const run = createDemoRunner(
			async () => module,
			(source) => loadEditedModule(source, importLibrary)
		);
		const request = { preset: id, revision: 1, values: {}, inputKinds: {} };
		const { reply: shipped } = await run(request);
		const { reply: linked } = await run({ ...request, source });
		expect(shipped.ok && linked.ok).toBe(true);
		if (!shipped.ok || !linked.ok) return;
		expect(linked.inputs).toEqual(shipped.inputs);
		expect(linked.stage).toEqual(shipped.stage);
		expect(linked.frame).toEqual(shipped.frame);
	});
}

test('meander isolates the trunk and measures the longer bend', () => {
	const input = resolveInput(meander.inputs);
	const first = meander.default(input);
	const last = meander.default({ ...input, sinuosity: 1.28 });
	expect(first.drawables.map(({ id }) => id)).toEqual(['meander']);
	expect(last.readings[0].value).toBeCloseTo(1.255, 3);
	expect(last.readings[1].value).toBeGreaterThan(first.readings[1].value);
});

test('relief preserves contour bands and omits the water mesh', () => {
	const input = resolveInput(relief.inputs);
	const low = relief.default({ ...input, relief: 0 });
	const high = relief.default(input);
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

test('the overview and side-lake retain their metric readings', () => {
	const frame = overview.default(resolveInput(overview.inputs));
	for (const [id, unit] of [
		['relief', 'm'],
		['water-share', '%'],
		['valley-length', 'km'],
		['median-river-width', 'm']
	] as const) {
		const reading = frame.readings.find((reading) => reading.id === id);
		expect(reading?.unit).toBe(unit);
		expect(Number(reading?.value)).toBeGreaterThan(0);
	}

	const input = resolveInput(sideLake.inputs);
	const lake = sideLake.default(input);
	const raisedRunoff = sideLake.default({ ...input, runoff: 1.5 });
	expect(Number(lake.readings.find(({ id }) => id === 'lake-area')?.value)).toBeGreaterThan(0);
	expect(
		Number(raisedRunoff.readings.find(({ id }) => id === 'water-share')?.value)
	).toBeGreaterThan(Number(lake.readings.find(({ id }) => id === 'water-share')?.value));
});
