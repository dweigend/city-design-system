import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import {
	expectHandoverOperations,
	expectTypologyInventory,
	readDoc
} from './module-catalogue-doc-check';
import { buildModuleCatalogue } from './module-catalogue';
import { readModuleCatalogue } from './read-module-catalogue';

test('discovers public names, aliases, the fixed caller, config ownership and known citations', () => {
	const [row] = buildModuleCatalogue(
		{
			'src/lib/core/marker/index.ts': [
				'/** Module: Places a survey marker. */',
				'export {',
				'  /** Marks the measured position. */ Survey as Marker,',
				'  /** Local XY coordinates in meters. */ type Point',
				"} from './marker';",
				'/** Survey marker label. */',
				'export interface Label { name: string }',
				'/** Registered marker roles. */',
				'export const roles = [];',
				'/** Names of sample markers. */',
				'export const { names } = examples;',
				'/** Creates a sample marker. */',
				'export function create(): void;',
				'export function create() {}'
			].join('\n'),
			'src/lib/core/marker/marker.ts':
				"import { defaults } from '../../../config/survey'; // LIB-2, LIB-999",
			'src/lib/core/marker/example.ts':
				"import { create } from './index'; export const example = () => create();",
			'src/config/survey/index.ts': '// GRID-1',
			'src/lib/core/marker/contract.test.ts': '// LIB-7'
		},
		new Set(['LIB-2', 'LIB-7', 'GRID-1'])
	);
	expect(row).toEqual({
		module: 'core/marker',
		purpose: 'Places a survey marker.',
		exports: ['Marker', 'Point', 'Label', 'roles', 'names', 'create'],
		exportDocumentation: {
			Marker: 'Marks the measured position.',
			Point: 'Local XY coordinates in meters.',
			Label: 'Survey marker label.',
			roles: 'Registered marker roles.',
			names: 'Names of sample markers.',
			create: 'Creates a sample marker.'
		},
		example: 'src/lib/core/marker/example.ts',
		exampleCall: 'example',
		exampleDemo: null,
		config: ['survey'],
		principles: ['GRID-1', 'LIB-2'],
		errors: []
	});
});

test('reports missing purpose, missing example and example without a caller', () => {
	const rows = buildModuleCatalogue(
		{
			'src/lib/core/marker/index.ts': 'export const marker = 1;',
			'src/lib/core/marker/contract.test.ts': '',
			'src/lib/core/unusable/index.ts': '/** Module: Marks a site. */',
			'src/lib/core/unusable/contract.test.ts': '',
			'src/lib/core/unusable/example.ts': 'export const marker = 1;',
			'src/lib/core/helpers.ts': 'export const helper = 1;'
		},
		new Set()
	);
	expect(rows.map(({ errors }) => errors)).toEqual([
		[
			'Missing module purpose in index.ts',
			'Missing example.ts',
			'Missing export documentation for marker'
		],
		['Missing example caller']
	]);
});

test('rejects whitespace purposes and examples whose result bypasses their public entry', () => {
	const entry = 'src/lib/core/marker/index.ts';
	const example = 'src/lib/core/marker/example.ts';
	const sources = {
		[entry]: '/** Module:    */\n/** Creates a marker. */\nexport function create() { return 1; }',
		'src/lib/core/marker/contract.test.ts': ''
	};
	for (const body of [
		'export const example = () => 1;',
		"import { create } from './index'; export function example() { create(); return 1; }",
		"import { create } from './private'; export const example = () => create();"
	]) {
		const [row] = buildModuleCatalogue({ ...sources, [example]: body }, new Set());
		expect(row.errors).toEqual(['Missing module purpose in index.ts', 'Missing example caller']);
	}
	const [row] = buildModuleCatalogue(
		{
			...sources,
			[example]:
				"import { create as build } from './index'; export function example() { const output = build(); return { output }; }"
		},
		new Set()
	);
	expect(row.exampleCall).toBe('example');
});

test('reads the UI example exemption from the architecture standard', () => {
	const entries = {
		'src/lib/ui/button/index.ts': '/** Module: Runs an action. */',
		'src/lib/scene/stage-view/index.ts': '/** Module: Hosts a stage. */'
	};
	const rule =
		'Modules under `src/lib/ui` are presentational and are demonstrated on the `/interface` page instead of carrying `contract.test.ts` and `example.ts`.';
	const rows = buildModuleCatalogue(
		{ ...entries, 'docs/standards/ARCHITECTURE.md': rule },
		new Set()
	);
	expect(rows.map(({ errors, exampleDemo }) => [errors, exampleDemo])).toEqual([
		[['Missing contract.test.ts', 'Missing example.ts'], null],
		[[], '/interface']
	]);
	expect(buildModuleCatalogue(entries, new Set())[1].errors).toEqual([
		'Missing contract.test.ts',
		'Missing example.ts'
	]);
});

const rows = await readModuleCatalogue();

test('reports folders without an entry and entries without a contract test', () => {
	const rows = buildModuleCatalogue(
		{
			'src/lib/core/orphan/private.ts': '',
			'src/lib/facade/orphan/private.ts': '',
			'src/lib/core/marker/index.ts':
				'/** Module: Marks a site. */\n/** Creates a marker. */\nexport function create() { return 1; }',
			'src/lib/core/marker/example.ts':
				"import { create } from './index'; export const example = () => create();"
		},
		new Set(),
		['src/lib/core/empty']
	);
	expect(rows.map(({ module, errors }) => [module, errors])).toEqual([
		['core/empty', ['Missing index.ts']],
		['core/marker', ['Missing contract.test.ts']],
		['core/orphan', ['Missing index.ts']],
		['facade/orphan', ['Missing index.ts']]
	]);
});

test('discovers the real registry and stage modules', () => {
	expect(rows.map(({ module }) => module)).toContain('world/asset-registry');
	expect(rows.map(({ module }) => module)).toContain('scene/stage');
	expect(rows.filter(({ errors }) => errors.length)).toEqual([]);
	expect(rows.find(({ module }) => module === 'ui/file-picker')?.exampleDemo).toBe('/sandbox');
	expect(rows.find(({ module }) => module === 'ui/scale-legend')?.exampleDemo).toBe('/city');
});
test('the typology inventory accepts a facade column between scene and UI', () => {
	const header = (layers: string[]) =>
		`| Pillar | Responsibility | ${layers.map((layer) => `\`${layer}\``).join(' | ')} |`;
	const inventory = (layers: string[], cells: string[], counts: string) =>
		[
			`The inventory covers 6 modules from \`bun run modules:catalogue\` (${counts}).`,
			'',
			header(layers),
			`| ${layers.map(() => '---').join(' | ')} | --- | --- |`,
			`| **A** | Example | ${cells.join(' | ')} |`,
			'',
			'**Cross-cutting UI kit (1 modules).** `button`.',
			'',
			'## Place a New Capability'
		].join('\n');
	const catalogued = ['core/a', 'domain/b', 'world/c', 'scene/d', 'facade/catalog', 'ui/button'];
	const withFacade = ['core', 'domain', 'world', 'scene', 'facade', 'ui'];
	expectTypologyInventory(
		inventory(
			withFacade,
			['`a`', '`b`', '`c`', '`d`', '`catalog`', '—'],
			'1 core, 1 domain, 1 world, 1 scene, 1 facade, and 1 UI'
		),
		catalogued
	);
	const facadeFirst = ['facade', 'core', 'domain', 'world', 'scene', 'ui'];
	expect(() =>
		expectTypologyInventory(
			inventory(
				facadeFirst,
				['`catalog`', '`a`', '`b`', '`c`', '`d`', '—'],
				'1 facade, 1 core, 1 domain, 1 world, 1 scene, and 1 UI'
			),
			catalogued
		)
	).toThrow();
	const withoutFacade = ['core', 'domain', 'world', 'scene', 'ui'];
	expect(() =>
		expectTypologyInventory(
			inventory(
				withoutFacade,
				['`a`', '`b`', '`c`', '`d`', '—'],
				'1 core, 1 domain, 1 world, 1 scene, and 1 UI'
			),
			catalogued
		)
	).toThrow();
});

test('the typology lists every catalogued module exactly once with current counts', async () => {
	expectTypologyInventory(
		await readDoc('standards/LIBRARY_TYPOLOGY.md'),
		rows.map(({ module }) => module)
	);
});

test('the handover operation rows cover the architecture pipeline registry', async () => {
	expectHandoverOperations(await readDoc('development/sandbox-library-handover.md'));
});

test('rejects an indented row with an unbackticked operation', async () => {
	const document = await readDoc('development/sandbox-library-handover.md');
	const malformed = document.replace(
		'| `body-insert` (sink)',
		'  | bogus | | |\n| `body-insert` (sink)'
	);
	expect(() => expectHandoverOperations(malformed)).toThrow();
});

test('rejects a second sink row in place of pierce', async () => {
	const document = await readDoc('development/sandbox-library-handover.md');
	const malformed = document.replace('| `body-insert` (pierce)', '| `body-insert` (sink)');
	expect(() => expectHandoverOperations(malformed)).toThrow();
});

for (const { module, example, exampleCall } of rows) {
	if (!example || !exampleCall) continue;
	test(`module example: ${module}`, async () => {
		const imported = (await import(resolve(import.meta.dir, '..', example))) as Record<
			string,
			unknown
		>;
		const run = imported[exampleCall];
		if (typeof run !== 'function') throw new TypeError(`Expected callable export ${exampleCall}`);
		expect(await run()).toBeDefined();
	}, 30_000);
}
