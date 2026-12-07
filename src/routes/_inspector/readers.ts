import { defineInput, readInputVisibility, type InputSchema } from '$lib/core/params';
import { defaults } from '../../config/inspector';
import { descriptors, invalid, property } from './input';

export type Reader<T> = (value: unknown, path: string) => T;
type Readers = Record<string, Reader<unknown>>;
type ReadFields<R extends Readers> = { [K in keyof R]: ReturnType<R[K]> };
export function readFields<R extends Readers>(
	value: unknown,
	path: string,
	readers: R
): ReadFields<R> {
	const fields = descriptors(value, path);
	const entries = Reflect.ownKeys(fields).map((key) => {
		const at = `${path}.${String(key)}`;
		if (typeof key !== 'string' || !Object.hasOwn(readers, key)) invalid(at, 'unknown key');
		return [key, readers[key](property(fields[key], at), at)];
	});
	return Object.fromEntries(entries) as ReadFields<R>;
}

export function readTag(value: unknown, path: string) {
	const fields = descriptors(value, path);
	return property(Object.hasOwn(fields, 'kind') ? fields.kind : undefined, `${path}.kind`);
}

export function required<T extends object, K extends keyof T>(
	record: T,
	path: string,
	keys: readonly K[]
) {
	for (const key of keys) {
		if (!Object.hasOwn(record, key)) invalid(`${path}.${String(key)}`, 'required');
	}
	return record;
}

export function readArray<T>(value: unknown, path: string, limit: number, item: Reader<T>): T[] {
	if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype)
		invalid(path, 'expected an array');
	if (value.length > limit) invalid(path, `allows at most ${limit} entries`);
	if (Reflect.ownKeys(value).length !== value.length + 1)
		invalid(path, 'expected a dense array without extra keys');
	const result: T[] = [];
	for (let index = 0; index < value.length; index++) {
		const at = `${path}[${index}]`;
		result.push(item(property(Object.getOwnPropertyDescriptor(value, index), at), at));
	}
	return result;
}

export const text: Reader<string> = (value, path) => {
	if (typeof value !== 'string') invalid(path, 'expected text');
	return value;
};
export const bool: Reader<boolean> = (value, path) => {
	if (typeof value !== 'boolean') invalid(path, 'expected a boolean');
	return value;
};
export const readVisibleWhen: Reader<ReturnType<typeof readInputVisibility>> = (value, path) =>
	readInputVisibility(value, path, defaults.codeMaxReadings);

export const coordinate: Reader<number> = (value, path) => {
	if (typeof value !== 'number' || !Number.isFinite(Math.fround(value)))
		invalid(path, 'expected a finite Float32-representable number');
	return value;
};
export function oneOf<const T extends string>(keys: Readonly<Record<T, true>>): Reader<T> {
	return (value, path) => {
		if (typeof value !== 'string' || !Object.hasOwn(keys, value))
			invalid(path, `expected one of ${Object.keys(keys).join(', ')}`);
		return value as T;
	};
}

export function optional<T>(reader: Reader<T>): Reader<T | undefined> {
	return (value, path) => (value === undefined ? undefined : reader(value, path));
}

export function object<R extends Readers>(readers: R, keys: readonly (keyof R)[]) {
	return (value: unknown, path: string) => required(readFields(value, path, readers), path, keys);
}

export function point2(value: unknown, path: string): readonly [number, number] {
	const point = readArray(value, path, 2, coordinate);
	if (point.length !== 2) invalid(path, 'expected XY coordinates');
	return [point[0], point[1]];
}

export function point3(value: unknown, path: string): readonly [number, number, number] {
	const point = readArray(value, path, 3, coordinate);
	if (point.length !== 3) invalid(path, 'expected XYZ coordinates');
	return [point[0], point[1], point[2]];
}

const inputMetadata = {
	label: text,
	group: optional(text),
	description: optional(text),
	commit: optional(oneOf({ live: true, release: true })),
	visibleWhen: readVisibleWhen
};
const readNumber = object(
	{
		...inputMetadata,
		kind: optional(oneOf({ number: true })),
		min: coordinate,
		max: coordinate,
		step: coordinate,
		unit: text,
		default: coordinate
	},
	['label', 'min', 'max', 'step', 'unit', 'default']
);
const readBoolean = object(
	{
		...inputMetadata,
		kind: oneOf({ boolean: true }),
		default: bool
	},
	['label', 'kind', 'default']
);
const choiceValue = (value: unknown, path: string) =>
	typeof value === 'string' ? value : coordinate(value, path);
const readChoiceOption = object({ value: choiceValue, label: text }, ['value', 'label']);
const readChoice = object(
	{
		...inputMetadata,
		kind: oneOf({ choice: true }),
		default: choiceValue,
		options: (value, path) => readArray(value, path, defaults.codeMaxReadings, readChoiceOption)
	},
	['label', 'kind', 'default', 'options']
);

export function readInputSchema(value: unknown): InputSchema {
	const inputs = descriptors(value, 'inputs');
	const keys = Reflect.ownKeys(inputs);
	if (keys.length > defaults.codeMaxReadings) invalid('inputs', 'too many input fields');
	const entries = keys.map((key) => {
		if (typeof key !== 'string' || !/^[a-zA-Z_$][0-9a-zA-Z_$]*$/.test(key))
			invalid('inputs', 'expected a parameter name');
		const path = `inputs.${key}`;
		const field = property(inputs[key], path);
		const kind = descriptors(field, path).kind;
		const reader = !kind
			? readNumber
			: {
					number: readNumber,
					choice: readChoice,
					boolean: readBoolean
				}[oneOf({ number: true, choice: true, boolean: true })(readTag(field, path), path)];
		return [key, reader(field, path)] as const;
	});
	return defineInput(Object.fromEntries(entries));
}
