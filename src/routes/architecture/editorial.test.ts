import { expect, test } from 'bun:test';
import * as editorial from './editorial';

test('lists all twelve architecture theme bands in order', () => {
	expect(editorial.principleBands.map(({ id }) => id)).toEqual([
		'01',
		'02',
		'03',
		'04',
		'05',
		'06',
		'07',
		'08',
		'09',
		'10',
		'11',
		'12'
	]);
});

test('preserves the Grammar Bible method and historical card sequences', () => {
	expect(editorial.generativeMethods.map(({ title, pillar }) => [title, pillar])).toEqual([
		['Split Grammar', 'B'],
		['Shape Grammar', 'B'],
		['CGA Shape', 'B'],
		['CGA++', 'B'],
		['Model Synthesis / WFC', 'B'],
		['Boundary Tiling', 'E'],
		['Discrete Aggregation', 'B'],
		['Graph Grammar', 'B'],
		['L-System', 'B'],
		['Form Finding', 'C'],
		['Facade Grammar', 'E'],
		['Floor Plan Synthesis', 'B'],
		['Topology Optimization', 'C']
	]);
	expect(editorial.historicalCards.map(({ id }) => id)).toEqual([
		'P1',
		'P2',
		'P3',
		'P4',
		'P5',
		'P6',
		'P7',
		'P8',
		'P9',
		'P10',
		'P11'
	]);
});

test('keeps private board links and local paths out of the editorial text', async () => {
	const components = await Promise.all([
		Bun.file(new URL('./ArchitectureEditorial.svelte', import.meta.url)).text(),
		Bun.file(new URL('./SandboxSupplement.svelte', import.meta.url)).text()
	]);
	const copy = [JSON.stringify(editorial), ...components].join('\n');

	expect(copy).not.toMatch(/\/(?:home|Users|mnt|tmp)\/|file:\/\/|[a-z]:\\+Users\\+/i);
	expect(copy).not.toMatch(/(?:https?:\/\/[^\s"']*\/(?:boards|lab)\/|\.ts\.net\b|\blocalhost\b)/i);
});
