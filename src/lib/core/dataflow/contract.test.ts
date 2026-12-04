import { expect, test } from 'bun:test';
import { example } from './example';
import { createOpRegistry } from './index';

test('a registered operation executes with typed inputs and parameters', () => {
	expect(example()).toEqual({ ok: true, value: 5 });
});

test('registration keeps insertion order and rejects duplicates', () => {
	const ports = { inputs: [], outputs: [] };
	const run = () => ({ ok: true, value: undefined }) as const;
	const first = { id: 'first', ports, run };
	const second = { id: 'second', ports, run };
	const registry = createOpRegistry([second, first]);
	expect(registry.ids).toEqual(['second', 'first']);
	expect(registry.get('first')).toBe(first);
	expect(registry.get('missing')).toBeUndefined();
	expect(() => createOpRegistry([first, first])).toThrow(RangeError);
});
