import { resolveInput, type InputSchema } from '$lib/core/params';
import type { Input } from './types';

export function invalid(path: string, expected: string): never {
	throw new TypeError(`${path}: ${expected}`);
}

export function descriptors(value: unknown, path: string) {
	if (!value || typeof value !== 'object') invalid(path, 'expected a plain object');
	const prototype: unknown = Object.getPrototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null)
		invalid(path, 'expected a plain object');
	return Object.getOwnPropertyDescriptors(value);
}

export function property(descriptor: PropertyDescriptor | undefined, path: string): unknown {
	if (!descriptor || !Object.hasOwn(descriptor, 'value')) invalid(path, 'expected a data property');
	return descriptor.value;
}

export function normalizeInput(schema: InputSchema, value: unknown, canonical = false): Input {
	const fields = descriptors(value, 'input');
	const entries = Reflect.ownKeys(fields).map((key) => {
		const path = `input.${String(key)}`;
		if (typeof key !== 'string' || !Object.hasOwn(schema, key)) invalid(path, 'unknown key');
		const field = property(fields[key], path);
		if (typeof field !== 'boolean' && typeof field !== 'number' && typeof field !== 'string')
			invalid(path, 'expected a primitive parameter value');
		return [key, field] as const;
	});
	const input: Input = Object.fromEntries(entries);
	const resolved = resolveInput(schema, input);
	if (canonical) {
		for (const [key, value] of Object.entries(resolved)) {
			if (!Object.hasOwn(input, key) || !Object.is(value, input[key]))
				invalid(`input.${key}`, 'frame input must already be canonical');
		}
	}
	return resolved;
}
