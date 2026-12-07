import { expect, test } from 'bun:test';
import { defineInput } from '$lib/core/params';
import { defaults } from '../../config/inspector';
import { createDemoRunner } from './demo-runner';
import type { DemoRun } from './demo-wire';
import { readPresetManifest } from './manifest.server';
import { readPresetModule } from './preset-modules.js';
import { loadEditedModule } from './transpile';

const format = (await Bun.file(
	new URL('../../config/code-editor/format.json', import.meta.url)
).json()) as {
	codeTabSize: number;
	codeColumns: number;
};

export function presetRunner(module: unknown) {
	return createDemoRunner(
		async () => module,
		(source) =>
			loadEditedModule(source, async (path) => {
				if (readPresetModule(path)) return import(path);
			})
	);
}

export function presetRequest(overrides: Partial<DemoRun> = {}): DemoRun {
	return { preset: 'test', revision: 1, values: {}, inputKinds: {}, ...overrides };
}

const visibilityFields = {
	guides: { kind: 'boolean', label: 'Guides', default: true },
	outline: {
		kind: 'boolean',
		label: 'Outline',
		default: true,
		visibleWhen: { key: 'guides', equals: true }
	},
	detail: {
		kind: 'boolean',
		label: 'Detail',
		default: false,
		visibleWhen: { key: 'missing', oneOf: ['plan', Number.MAX_VALUE, false] }
	}
} as const;
const visibilityPreset = {
	label: 'Visibility',
	inputs: defineInput(visibilityFields),
	default: () => ({ stage: { label: 'Visibility' }, drawables: [] })
};

function visibilitySource(fields: string) {
	return `
		export const label = 'Visibility';
		export const inputs = ${fields};
		export default function draw() {
			return { stage: { label }, drawables: [] };
		}
	`;
}

test('shipped manifest and edited preset replies carry the same visibility data', async () => {
	const [preset] = readPresetManifest('contract', {
		'../contract/presets/01-visibility.ts': visibilityPreset
	});
	expect(preset).toEqual({ id: 'visibility', label: 'Visibility', inputs: visibilityFields });

	const run = presetRunner(visibilityPreset);
	const request = presetRequest({ values: { guides: false }, inputKinds: { guides: 'boolean' } });
	const { reply: shipped } = await run(request);
	const { reply: edited } = await run({
		...request,
		source: visibilitySource(JSON.stringify(visibilityFields))
	});
	if (!shipped.ok) throw new Error(shipped.diagnostic.message);
	if (!edited.ok) throw new Error(edited.diagnostic.message);
	expect(shipped.inputs).toEqual(preset.inputs);
	expect(structuredClone(edited).inputs).toEqual(preset.inputs);
	expect(edited.frame.input).toEqual({ guides: false, outline: true, detail: false });

	const oversized = {
		label: 'Oversized',
		inputs: defineInput({
			outline: {
				kind: 'boolean',
				label: 'Outline',
				default: true,
				visibleWhen: {
					key: 'guides',
					oneOf: Array<boolean>(defaults.codeMaxReadings + 1).fill(true)
				}
			}
		})
	};
	expect(() =>
		readPresetManifest('contract', { '../contract/presets/01-oversized.ts': oversized })
	).toThrow('inputs.outline.visibleWhen.oneOf: allows at most');
});

test.each([
	['{ key: "guides", equals: true, oneOf: [false] }', 'exactly one'],
	['{ key: "guides", equals: Infinity }', 'finite number'],
	['{ key: "guides", oneOf: [] }', 'non-empty array'],
	[`{ key: "guides", oneOf: Array(${defaults.codeMaxReadings + 1}).fill(true) }`, 'at most'],
	['{ get key() { throw new Error("getter ran"); }, equals: true }', 'data property'],
	['{ key: "guides", oneOf: [null] }', 'finite number']
])('edited preset rejects malformed visibleWhen %s', async (visibleWhen, diagnostic) => {
	const run = presetRunner(visibilityPreset);
	const { reply } = await run(
		presetRequest({
			source: visibilitySource(
				`{ outline: { kind: 'boolean', label: 'Outline', default: true, visibleWhen: ${visibleWhen} } }`
			)
		})
	);
	if (reply.ok) throw new Error('Expected invalid visibility metadata to fail');
	expect(reply.diagnostic.message).toStartWith('inputs.outline.visibleWhen');
	expect(reply.diagnostic.message).toContain(diagnostic);
});

export function testPresetFiles(directory: URL, modules: Readonly<Record<string, unknown>>) {
	const files = [...new Bun.Glob('[0-9]*-*.ts').scanSync(directory.pathname)].sort();
	test('every numbered preset has a contract case', () => {
		expect(files).toEqual(
			Object.keys(modules)
				.map((id) => id + '.ts')
				.sort()
		);
	});
	for (const [id, module] of Object.entries(modules)) {
		test(`${id} fits the editor and links to the same validated frame`, async () => {
			const source = await Bun.file(new URL(id + '.ts', directory)).text();
			expect(Object.keys(module as object).sort()).toEqual(['default', 'inputs', 'label']);
			const chapter = directory.pathname.split('/').slice(-3, -2)[0];
			const [manifest] = readPresetManifest(chapter, {
				[`../${chapter}/presets/${id}.ts`]: module as { label: unknown; inputs: unknown }
			});
			expect(source.split('\n')[1]).toStartWith('// Try: ');
			expect(source.match(/^\/\/ [1-4] \w+$/gm)).toEqual([
				'// 1 Imports',
				'// 2 Variables',
				'// 3 Inputs',
				'// 4 Visualization'
			]);
			for (const line of source.split('\n')) {
				const width = line.replaceAll('\t', ' '.repeat(format.codeTabSize)).length;
				if (width > format.codeColumns) throw new Error(`${width} columns: ${line}`);
			}
			const run = presetRunner(module);
			const request = presetRequest();
			const { reply: shipped } = await run(request);
			const { reply: linked } = await run({ ...request, source });
			if (!shipped.ok) throw new Error(shipped.diagnostic.message);
			if (!linked.ok) throw new Error(linked.diagnostic.message);
			expect(manifest.inputs).toEqual(shipped.inputs);
			expect(linked.inputs).toEqual(shipped.inputs);
			expect(linked.stage).toEqual(shipped.stage);
			expect(linked.frame).toEqual(shipped.frame);
			expect(shipped.frame.kind).toBe('frame');
		});
	}
}
