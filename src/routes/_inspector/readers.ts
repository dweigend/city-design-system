import { defineInput, readInputVisibility, resolveInput, type InputSchema } from '$lib/core/params';
import { defaults } from '../../config/inspector';
import type { Input } from './types';

export type Reader<T> = (value: unknown, path: string) => T;
type Fields = Record<string, Reader<unknown> & { optional?: true }>;
type Decoded<R extends Fields> = { [K in keyof R]: ReturnType<R[K]> };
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
export function readTag(value: unknown, path: string) {
	const entries = descriptors(value, path);
	return property(Object.hasOwn(entries, 'kind') ? entries.kind : undefined, `${path}.kind`);
}
export function fields<const K extends string, R>(read: R, ...keys: K[]) {
	return Object.fromEntries(keys.map((key) => [key, read])) as Record<K, R>;
}
function record<T>(
	value: unknown,
	path: string,
	read: (key: string, entry: PropertyDescriptor, at: string) => T,
	limit?: number
) {
	const entries = descriptors(value, path);
	const keys = Reflect.ownKeys(entries);
	if (limit !== undefined && keys.length > limit) invalid(path, 'too many input fields');
	return Object.fromEntries(
		keys.map((key) => {
			const at = `${path}.${String(key)}`;
			if (typeof key !== 'string') {
				if (limit !== undefined) invalid(path, 'expected a parameter name');
				invalid(at, 'unknown key');
			}
			return [key, read(key, entries[key], at)];
		})
	);
}
export function object<R extends Fields>(readers: R) {
	const required = Object.keys(readers).filter((key) => !readers[key].optional);
	return (value: unknown, path: string) => {
		const result = record(value, path, (key, entry, at) => {
			if (!Object.hasOwn(readers, key)) invalid(at, 'unknown key');
			return readers[key](property(entry, at), at);
		});
		for (const key of required)
			if (!Object.hasOwn(result, key)) invalid(`${path}.${key}`, 'required');
		return result as Decoded<R>;
	};
}
export function readArray<T>(value: unknown, path: string, limit: number, item: Reader<T>): T[] {
	if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)
		invalid(path, 'expected an array');
	const { length } = value;
	if (length > limit) invalid(path, `allows at most ${limit} entries`);
	if (Reflect.ownKeys(value).length !== length + 1)
		invalid(path, 'expected a dense array without extra keys');
	return Array.from({ length }, (_, index) => {
		const at = `${path}[${index}]`;
		return item(property(Object.getOwnPropertyDescriptor(value, index), at), at);
	});
}
export const list =
	<T>(limit: number, item: Reader<T>): Reader<T[]> =>
	(value, path) =>
		readArray(value, path, limit, item);
export function optional<T>(reader: Reader<T>, skipUndefined = true) {
	const read: Reader<T | undefined> = (value, path) =>
		skipUndefined && value === undefined ? undefined : reader(value, path);
	return Object.assign(read, { optional: true as const });
}
export function checked<T>(
	read: Reader<T>,
	valid: (value: T) => boolean,
	expected: string
): Reader<T> {
	return (value, path) => {
		const result = read(value, path);
		if (!valid(result)) invalid(path, expected);
		return result;
	};
}
export const text: Reader<string> = (value, path) => {
	if (typeof value !== 'string') invalid(path, 'expected text');
	return value;
};
export const bool: Reader<boolean> = (value, path) => {
	if (typeof value !== 'boolean') invalid(path, 'expected a boolean');
	return value;
};
export const coordinate: Reader<number> = (value, path) => {
	if (typeof value !== 'number' || !Number.isFinite(Math.fround(value)))
		invalid(path, 'expected a finite Float32-representable number');
	return value;
};
export function oneOf<const T extends string>(...keys: readonly T[]): Reader<T> {
	return (value, path) => {
		const key = keys.find((name) => name === value);
		if (key === undefined) invalid(path, `expected one of ${keys.join(', ')}`);
		return key;
	};
}
function point<const N extends 2 | 3>(size: N, axes: string) {
	const tuple = checked(
		list(size, coordinate),
		(p) => p.length === size,
		`expected ${axes} coordinates`
	);
	return tuple as Reader<N extends 2 ? [number, number] : [number, number, number]>;
}
export const point2 = point(2, 'XY');
export const point3 = point(3, 'XYZ');

const schemaLimit = defaults.codeMaxReadings;
const visibleWhen = optional((value, path) => readInputVisibility(value, path, schemaLimit), false);
const commit = optional(oneOf('live', 'release'));
const metadata = {
	label: text,
	group: optional(text),
	description: optional(text),
	commit,
	visibleWhen
};
const bounds = fields(coordinate, 'min', 'max', 'step');
const number = object({
	...metadata,
	kind: optional(oneOf('number')),
	...bounds,
	unit: text,
	default: coordinate
});
const boolean = object({ ...metadata, kind: oneOf('boolean'), default: bool });
const choiceValue: Reader<string | number> = (value, path) =>
	typeof value === 'string' ? value : coordinate(value, path);
const options = list(schemaLimit, object({ value: choiceValue, label: text }));
const choice = object({ ...metadata, kind: oneOf('choice'), default: choiceValue, options });
const kinds = { number, choice, boolean };
const readKind = oneOf('number', 'choice', 'boolean');
const name = /^[a-zA-Z_$][0-9a-zA-Z_$]*$/;
export function readInputSchema(value: unknown): InputSchema {
	const schema = record(
		value,
		'inputs',
		(key, entry, path) => {
			if (!name.test(key)) invalid('inputs', 'expected a parameter name');
			const field = property(entry, path);
			const kind = descriptors(field, path).kind;
			return (kind ? kinds[readKind(readTag(field, path), path)] : number)(field, path);
		},
		schemaLimit
	);
	return defineInput(schema);
}
export function normalizeInput(schema: InputSchema, value: unknown, canonical = false): Input {
	const input = record(value, 'input', (key, entry, path) => {
		if (!Object.hasOwn(schema, key)) invalid(path, 'unknown key');
		const field = property(entry, path);
		if (typeof field !== 'boolean' && typeof field !== 'number' && typeof field !== 'string')
			invalid(path, 'expected a primitive parameter value');
		return field;
	});
	const resolved = resolveInput(schema, input);
	if (canonical)
		for (const [key, value] of Object.entries(resolved))
			if (!Object.hasOwn(input, key) || !Object.is(value, input[key]))
				invalid(`input.${key}`, 'frame input must already be canonical');
	return resolved;
}
export const kindOf = (field: InputSchema[string]) => field.kind ?? 'number';
export const readKinds = (schema: InputSchema) =>
	Object.fromEntries(Object.entries(schema).map(([key, field]) => [key, kindOf(field)]));
