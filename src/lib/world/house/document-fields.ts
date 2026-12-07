import { Random } from '../../core/random';

export function readRecord(
	value: unknown,
	label: string,
	keys?: readonly string[]
): Record<string, unknown> {
	if (value === null || typeof value !== 'object' || Array.isArray(value))
		throw new TypeError(`Expected ${label} to be an object`);
	const prototype: unknown = Object.getPrototypeOf(value);
	if (prototype !== Object.prototype && prototype !== null)
		throw new TypeError(`Expected ${label} to be a plain object`);
	if (keys && Reflect.ownKeys(value).some((key) => typeof key !== 'string' || !keys.includes(key)))
		throw new TypeError(`Unknown field in ${label}`);
	// The plain-object check allows its fields to be read as unknown.
	return value as Record<string, unknown>;
}

export function readList(value: unknown, label: string): readonly unknown[] {
	if (!Array.isArray(value)) throw new TypeError(`Expected ${label} to be an array`);
	return value;
}

export function readString(value: unknown, label: string): string {
	if (typeof value !== 'string') throw new TypeError(`Expected ${label} to be a string`);
	return value;
}

export function readChoice<Choice extends string>(
	value: unknown,
	choices: readonly Choice[],
	label: string
): Choice {
	const match = choices.find((choice) => choice === value);
	if (match === undefined) throw new TypeError(`Unknown ${label}`);
	return match;
}

export function readFiniteNumber(value: unknown, label: string): number {
	if (typeof value !== 'number') throw new TypeError(`Expected ${label} to be a number`);
	if (!Number.isFinite(value)) throw new RangeError(`Expected ${label} to be finite`);
	return value;
}

export function readPositiveNumber(value: unknown, label: string): number {
	const number = readFiniteNumber(value, label);
	if (number <= 0) throw new RangeError(`Expected ${label} to be positive`);
	return number;
}

export function readCount(
	value: unknown,
	label: string,
	minimum = /* Exact arithmetic: counts are nonnegative by default. */ 0
): number {
	const count = readFiniteNumber(value, label);
	if (!Number.isSafeInteger(count) || count < minimum)
		throw new RangeError(`Expected ${label} to be a safe integer of at least ${minimum}`);
	return count;
}

export function readSeed(value: unknown): number {
	const seed = readFiniteNumber(value, 'seed');
	Random.create({ seed });
	return seed;
}
