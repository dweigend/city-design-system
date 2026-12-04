import { dataEntries, denseValues, list, record } from './document';
import { isReference } from './value-graph';

const negativeZero = /* Exact arithmetic: preserve the sign in a snapshot. */ -0;

type Scalar = string | number | boolean | null;
type Encoded = Scalar | readonly ['undefined' | 'negative-zero'] | Readonly<{ $ref: number }>;
type Entry = readonly [ContainerKind, readonly unknown[]];
type ContainerKind = 'list' | 'record' | 'null-record' | 'map' | 'set';
type Container = unknown[] | Record<string, unknown> | Map<unknown, unknown> | Set<unknown>;

function scalar(value: unknown): value is Scalar {
	return (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean' ||
		(typeof value === 'number' && Number.isFinite(value))
	);
}

function packObject(value: object, pack: (value: unknown) => Encoded): Entry {
	if (Array.isArray(value)) return ['list', denseValues(value).map(pack)];
	if (value instanceof Map)
		return ['map', [...value].map(([key, entry]) => [pack(key), pack(entry)])];
	if (value instanceof Set) return ['set', [...value].map(pack)];
	if (record(value)) {
		const tag = Object.getPrototypeOf(value) === null ? 'null-record' : 'record';
		return [tag, dataEntries(value).map(([key, entry]) => [key, pack(entry)])];
	}
	throw new TypeError('Operation needs a checkpoint codec for this value');
}

export function createCheckpointWriter(external: readonly object[]) {
	const objects: Entry[] = [];
	const references = new WeakMap(external.map((value, id) => [value, id] as const));
	const pending: { value: object; index: number }[] = [];

	function reference(value: object): Encoded {
		const existing = references.get(value);
		if (existing !== undefined) return { $ref: existing };
		const index = objects.length;
		const id = external.length + index;
		references.set(value, id);
		objects.push(['list', []]);
		pending.push({ value, index });
		return { $ref: id };
	}

	function encode(value: unknown): Encoded {
		if (value === undefined) return ['undefined'];
		if (Object.is(value, negativeZero)) return ['negative-zero'];
		if (scalar(value)) return value;
		if (!isReference(value)) throw new TypeError('Expected checkpoint data');
		return reference(value);
	}

	function pack(root: unknown): Encoded {
		const encoded = encode(root);
		while (pending.length) {
			const { value, index } = pending.pop() as (typeof pending)[number];
			objects[index] = packObject(value, encode);
		}
		return encoded;
	}
	return { objects, pack };
}

function readPair(pair: unknown): readonly [unknown, unknown] {
	const pairSize = /* Exact arithmetic: key and value in an entry. */ 2;
	if (!list(pair) || pair.length !== pairSize) throw new TypeError('Invalid checkpoint entry');
	return [pair[0], pair[1]];
}

function allocate(tag: unknown): Container {
	switch (tag) {
		case 'list':
			return [];
		case 'map':
			return new Map<unknown, unknown>();
		case 'set':
			return new Set<unknown>();
		case 'record':
			return {};
		case 'null-record':
			return Object.create(null) as Record<string, unknown>;
		default:
			throw new TypeError('Unknown checkpoint container');
	}
}

function hydrate(
	container: Container,
	entries: readonly unknown[],
	unpack: (value: unknown) => unknown
) {
	if (Array.isArray(container)) {
		for (const entry of entries) container.push(unpack(entry));
		return;
	}
	if (container instanceof Set) {
		for (const entry of entries) container.add(unpack(entry));
		return;
	}
	if (container instanceof Map) {
		for (const entry of entries) {
			const [key, value] = readPair(entry);
			container.set(unpack(key), unpack(value));
		}
		return;
	}
	for (const entry of entries) {
		const [key, value] = readPair(entry);
		if (typeof key !== 'string' || Object.hasOwn(container, key))
			throw new TypeError('Invalid checkpoint field name');
		Object.defineProperty(container, key, {
			value: unpack(value),
			enumerable: true,
			writable: true,
			configurable: true
		});
	}
}

function readReference(value: unknown, containers: readonly object[]) {
	if (!record(value) || Object.keys(value).length !== 1)
		throw new TypeError('Invalid checkpoint reference');
	const id = value.$ref;
	if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 || id >= containers.length)
		throw new TypeError('Invalid checkpoint object ID');
	return containers[id];
}

export function createCheckpointReader(objects: readonly unknown[], external: readonly object[]) {
	const entries = objects.map(readPair);
	const containers = entries.map(([tag]) => allocate(tag));
	const references = [...external, ...containers];
	function unpack(value: unknown): unknown {
		if (scalar(value)) return value;
		if (list(value) && value.length === 1) {
			if (value[0] === 'undefined') return undefined;
			if (value[0] === 'negative-zero') return negativeZero;
		}
		return readReference(value, references);
	}
	for (const [index, [, data]] of entries.entries()) {
		if (!list(data)) throw new TypeError('Invalid checkpoint object data');
		hydrate(containers[index], data, unpack);
	}
	return unpack;
}
