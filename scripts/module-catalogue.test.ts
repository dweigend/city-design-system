import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { architecturePipelineRegistry } from '../src/lib/world/architecture-graph';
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
		['core/orphan', ['Missing index.ts']]
	]);
});

test('discovers the real registry and stage modules', () => {
	expect(rows.map(({ module }) => module)).toContain('world/asset-registry');
	expect(rows.map(({ module }) => module)).toContain('scene/stage');
	expect(rows.filter(({ errors }) => errors.length)).toEqual([]);
	expect(rows.find(({ module }) => module === 'ui/file-picker')?.exampleDemo).toBe('/sandbox');
	expect(rows.find(({ module }) => module === 'ui/scale-legend')?.exampleDemo).toBe('/city');
});
const readDoc = (file: string) => Bun.file(resolve(import.meta.dir, '../docs', file)).text();

const inlineNames = (text: string) =>
	Array.from(text.matchAll(/`([a-z][a-z0-9-]*)`/g), ([, name]) => name);

test('the typology lists every catalogued module exactly once with current counts', async () => {
	const document = await readDoc('standards/LIBRARY_TYPOLOGY.md');
	const inventory = document.split('\n## Place a New Capability')[0];
	const table = inventory.split('\n').filter((line) => line.startsWith('|'));
	const layers = inlineNames(table[0] ?? '');
	expect(layers).toEqual(['core', 'domain', 'world', 'scene', 'ui']);
	const modules = table.slice(2).flatMap((line) => {
		const cells = line.split('|').slice(3, -1);
		expect(cells).toHaveLength(layers.length);
		return cells.flatMap((cell, index) =>
			inlineNames(cell).map((name) => `${layers[index]}/${name}`)
		);
	});
	const kit = inventory.match(/^\*\*Cross-cutting UI kit \((\d+) modules\)\.\*\* (.+)$/m);
	if (!kit) throw new Error('Missing cross-cutting UI kit inventory');
	const kitNames = inlineNames(kit[2]);
	expect(Number(kit[1])).toBe(kitNames.length);
	modules.push(...kitNames.map((name) => `ui/${name}`));

	const catalogued = rows.map(({ module }) => module);
	expect(modules.sort()).toEqual(catalogued.toSorted());

	const counts = layers.map(
		(layer) =>
			`${catalogued.filter((module) => module.startsWith(`${layer}/`)).length} ${layer === 'ui' ? 'UI' : layer}`
	);
	expect(inventory).toContain(
		`The inventory covers ${catalogued.length} modules from \`bun run modules:catalogue\` (${counts.slice(0, -1).join(', ')}, and ${counts.at(-1)}).`
	);
});

test('the handover operation rows cover the architecture pipeline registry', async () => {
	const document = await readDoc('development/sandbox-library-handover.md');
	const operations = document.split('\n## Library operations\n')[1]?.split('\n## ')[0];
	const table = operations?.split('\n').filter((line) => line.startsWith('|')) ?? [];
	const tokens = table.slice(2).flatMap((line) => line.split('|')[1].split(','));
	const ids = tokens.flatMap((token) => {
		const cell = token.trim();
		expect(cell).toMatch(/^(?:`[a-z][a-z0-9-]*`|`body-insert` \((?:sink|pierce)\))$/);
		return inlineNames(cell);
	});
	// Sink and pierce share one registry ID and have separate acceptance links.
	expect(ids.toSorted()).toEqual([...architecturePipelineRegistry.ids, 'body-insert'].toSorted());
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
