import { allocate, allocateView, hydrate, packContainer, readEntry } from './checkpoint-containers';
import { list, record } from './document';
import { isPlainData, isReference } from './value-graph';

const negativeZero = /* Exact arithmetic: preserve the sign in a snapshot. */ -0;

export function createCheckpointWriter(prefix: readonly object[]) {
	const objects: unknown[] = [];
	const references = new WeakMap(prefix.map((value, id) => [value, id] as const));
	const pending: { value: object; index: number }[] = [];

	function reference(value: object) {
		const existing = references.get(value);
		if (existing !== undefined) return { $ref: existing };
		const index = objects.length;
		const id = prefix.length + index;
		references.set(value, id);
		objects.push(null);
		pending.push({ value, index });
		return { $ref: id };
	}

	function encode(value: unknown): unknown {
		if (isReference(value)) return reference(value);
		if (value === undefined) return ['undefined'];
		if (Object.is(value, negativeZero)) return ['negative-zero'];
		if (typeof value === 'number' && !Number.isFinite(value)) return ['number', String(value)];
		if (typeof value === 'bigint') return ['bigint', String(value)];
		if (typeof value === 'symbol') throw new TypeError('Expected checkpoint data');
		return value;
	}

	function pack(root: unknown): unknown {
		const encoded = encode(root);
		while (pending.length) {
			const { value, index } = pending.pop() as (typeof pending)[number];
			objects[index] = packContainer(value, encode);
		}
		return encoded;
	}
	return { objects, pack };
}

function readReference(value: unknown, containers: readonly (object | undefined)[]) {
	if (!record(value) || Object.keys(value).length !== 1)
		throw new TypeError('Invalid checkpoint reference');
	const id = value.$ref;
	if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 || id >= containers.length)
		throw new TypeError('Invalid checkpoint object ID');
	const result = containers[id];
	if (!result) throw new TypeError('Unallocated checkpoint reference');
	return result;
}

const specialNumbers = new Set<unknown>(['Infinity', '-Infinity', 'NaN']);

function readScalar(value: readonly unknown[]) {
	const [tag, data] = value;
	if (tag === 'undefined' && value.length === 1) return undefined;
	if (tag === 'negative-zero' && value.length === 1) return negativeZero;
	if (tag === 'bigint' && typeof data === 'string') return BigInt(data);
	if (tag === 'number' && specialNumbers.has(data)) return Number(data);
	throw new TypeError('Invalid checkpoint scalar');
}

export function createCheckpointReader(objects: readonly unknown[], prefix: readonly object[]) {
	const entries = objects.map(readEntry);
	const references = [...prefix, ...entries.map(allocate)];
	function unpack(value: unknown): unknown {
		if (list(value)) return readScalar(value);
		if (isReference(value)) return readReference(value, references);
		if (isPlainData(value)) return value;
		throw new TypeError('Invalid checkpoint value');
	}
	for (const [i, entry] of entries.entries())
		if (entry.kind === 'view') references[prefix.length + i] = allocateView(entry.data, unpack);
	for (const [i, entry] of entries.entries())
		hydrate(references[prefix.length + i] as object, entry, unpack);
	return unpack;
}
