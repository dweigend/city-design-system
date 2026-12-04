import { record } from './document';
import { isReference, reachableObjects } from './value-graph';

type DetachOptions = {
	reuse?: (source: object) => object | undefined;
	copied?: (source: object, copy: object) => void;
};

function isBuffer(value: object): value is ArrayBufferLike {
	return (
		value instanceof ArrayBuffer ||
		(typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer)
	);
}

function copyView(source: ArrayBufferView, buffer: ArrayBufferLike) {
	if (source instanceof DataView) return new DataView(buffer, source.byteOffset, source.byteLength);
	const array = source as ArrayBufferView & { length: number };
	const Type = array.constructor as new (
		buffer: ArrayBufferLike,
		offset: number,
		length: number
	) => ArrayBufferView;
	return new Type(buffer, array.byteOffset, array.length);
}

function copyProperties(source: object, target: object, clone: (value: unknown) => unknown) {
	for (const key of Reflect.ownKeys(source)) {
		const descriptor = Object.getOwnPropertyDescriptor(source, key) as PropertyDescriptor;
		if ('value' in descriptor) descriptor.value = clone(descriptor.value);
		Object.defineProperty(target, key, descriptor);
	}
	if (!Object.isExtensible(source)) Object.preventExtensions(target);
}

function emptyContainer(source: object): object | undefined {
	if (source instanceof Map) return new Map<unknown, unknown>();
	if (source instanceof Set) return new Set<unknown>();
	if (Array.isArray(source)) return [];
	if (record(source))
		return Object.getPrototypeOf(source) === null ? (Object.create(null) as object) : {};
}

function populate(source: object, target: object, clone: (value: unknown) => unknown) {
	if (source instanceof Map && target instanceof Map) {
		for (const [key, value] of source) target.set(clone(key), clone(value));
		return;
	}
	if (source instanceof Set && target instanceof Set) {
		for (const value of source) target.add(clone(value));
		return;
	}
	copyProperties(source, target, clone);
}

function createDataCloner(options: DetachOptions) {
	const copies = new WeakMap<object, object>();
	const pending: { source: object; target: object }[] = [];

	function remember(source: object, target: object) {
		copies.set(source, target);
		options.copied?.(source, target);
		return target;
	}

	function bufferCopy(source: ArrayBufferLike) {
		const existing = copies.get(source) ?? options.reuse?.(source);
		if (existing) return existing as ArrayBufferLike;
		return remember(source, source.slice(0)) as ArrayBufferLike;
	}

	function allocate(source: object) {
		if (isBuffer(source)) return source.slice(0);
		if (ArrayBuffer.isView(source)) return copyView(source, bufferCopy(source.buffer));
		const target = emptyContainer(source);
		if (!target) return source;
		pending.push({ source, target });
		return target;
	}

	function clone(value: unknown): unknown {
		if (!isReference(value)) return value;
		const existing = copies.get(value) ?? options.reuse?.(value);
		return existing ?? remember(value, allocate(value));
	}

	return (value: unknown) => {
		const result = clone(value);
		while (pending.length) {
			const { source, target } = pending.pop() as (typeof pending)[number];
			populate(source, target, clone);
		}
		return result;
	};
}

function freezeClosure(objects: readonly object[]) {
	for (const value of objects) if (Array.isArray(value) || record(value)) Object.freeze(value);
}

export function detachOutput<T>(value: T, options: DetachOptions = {}): T {
	if (!isReference(value)) return value;
	const reused = options.reuse?.(value);
	if (reused) return reused as T;
	const objects = reachableObjects([value]);
	if (objects.some((entry) => typeof entry === 'function')) {
		// Copying sibling data would leave the methods pointing into a different object graph.
		freezeClosure(objects);
		options.copied?.(value, value);
		return value;
	}
	return createDataCloner(options)(value) as T;
}

export function detachOutputs(values: readonly unknown[]): unknown[] {
	const intact = new WeakSet<object>();
	for (const value of values) {
		if (!isReference(value) || intact.has(value)) continue;
		const objects = reachableObjects([value]);
		if (!objects.some((entry) => typeof entry === 'function')) continue;
		freezeClosure(objects);
		for (const object of objects) intact.add(object);
	}
	const clone = createDataCloner({ reuse: (value) => (intact.has(value) ? value : undefined) });
	return values.map(clone);
}
