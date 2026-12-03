import { expect, test } from 'bun:test';
import { example } from './example';

test('a comparison repeats the family and preserves the order of its detail levels', () => {
	const { surfaces } = example();
	expect(surfaces.map(({ family, level }) => [family, level])).toEqual([
		['stripe', 'near'],
		['stripe', 'mid'],
		['stripe', 'pencil']
	]);
});
