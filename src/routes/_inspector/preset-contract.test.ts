import { expect, test } from 'bun:test';
import { createDemoRunner } from './demo-runner';
import type { DemoRun } from './demo-wire';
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
			expect(linked.inputs).toEqual(shipped.inputs);
			expect(linked.stage).toEqual(shipped.stage);
			expect(linked.frame).toEqual(shipped.frame);
			expect(shipped.frame.kind).toBe('frame');
		});
	}
}
