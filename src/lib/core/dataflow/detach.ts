import { record } from './document';
import { isReference, reachableObjects } from './value-graph';

type DetachOptions = {
	external?: WeakSet<object>;
	reuse?: (source: object) => object | undefined;
	copied?: (source: object, copy: object) => void;
};

export type DetachedOutput<T> = {
	value: T;
	hasClosure: boolean;
	unfreezableClosure: boolean;
};

function isBuffer(value: object): value is ArrayBufferLike {
	return (
		value instanceof ArrayBuffer ||
		(typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer)
	);
}

export function isMutableContainer(value: object): boolean {
	return (
		value instanceof Map || value instanceof Set || isBuffer(value) || ArrayBuffer.isView(value)
	);
}

export function ownClosureBearing(value: object): boolean {
	if (typeof value === 'function') return true;
	const knownContainer = isMutableContainer(value);
	if (!knownContainer && !Array.isArray(value) && !record(value)) return true;
	for (const key of Reflect.ownKeys(value)) {
		const descriptor = Object.getOwnPropertyDescriptor(value, key);
		if (!descriptor) continue;
		if (!('value' in descriptor) || typeof descriptor.value === 'function') return true;
	}
	return false;
}

function classifyClosureGraph(root: unknown) {
	const all = reachableObjects([root]);
	if (!all.some(ownClosureBearing))
		return { hasClosure: false, unfreezableClosure: false, intact: [] as object[] };
	// Any function in the output may lexically close over any sibling object or container.
	// Keep the whole graph intact; if it contains any mutable container, skip caching it.
	return {
		hasClosure: true,
		unfreezableClosure: all.some(isMutableContainer),
		intact: all
	};
}

function isDetachedBuffer(value: ArrayBufferLike): boolean {
	return value instanceof ArrayBuffer && value.detached;
}

function copyView(source: ArrayBufferView, buffer: ArrayBufferLike, detached: boolean) {
	if (source instanceof DataView)
		return detached
			? new DataView(buffer)
			: new DataView(buffer, source.byteOffset, source.byteLength);
	const array = source as ArrayBufferView & { length: number };
	const Type = array.constructor as new (
		buffer: ArrayBufferLike,
		offset?: number,
		length?: number
	) => ArrayBufferView;
	return detached ? new Type(buffer) : new Type(buffer, array.byteOffset, array.length);
}

function isTypedArrayIndex(source: object, key: string | symbol): boolean {
	if (!ArrayBuffer.isView(source) || source instanceof DataView || typeof key !== 'string')
		return false;
	const index = Number(key);
	return (
		Number.isInteger(index) &&
		index >= 0 &&
		index < (source as ArrayBufferView & { length: number }).length &&
		String(index) === key
	);
}

function copyProperties(source: object, target: object, clone: (value: unknown) => unknown) {
	for (const key of Reflect.ownKeys(source)) {
		if (isTypedArrayIndex(source, key)) continue;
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
		copyProperties(source, target, clone);
		return;
	}
	if (source instanceof Set && target instanceof Set) {
		for (const value of source) target.add(clone(value));
		copyProperties(source, target, clone);
		return;
	}
	copyProperties(source, target, clone);
}

function createDataCloner(options: DetachOptions) {
	const copies = new WeakMap<object, object>();
	const pending: { source: object; target: object }[] = [];
	const toDetach: ArrayBuffer[] = [];

	function remember(source: object, target: object) {
		copies.set(source, target);
		options.copied?.(source, target);
		return target;
	}

	function cloneBuffer(source: ArrayBufferLike) {
		if (!isDetachedBuffer(source)) return source.slice(0);
		const fresh = new ArrayBuffer(/* Exact arithmetic: detached buffers carry zero bytes. */ 0);
		toDetach.push(fresh);
		return fresh;
	}

	function bufferCopy(source: ArrayBufferLike) {
		const existing = copies.get(source) ?? options.reuse?.(source);
		if (existing) return existing as ArrayBufferLike;
		const target = cloneBuffer(source);
		pending.push({ source, target });
		return remember(source, target) as ArrayBufferLike;
	}

	function allocate(source: object) {
		if (isBuffer(source)) {
			const target = cloneBuffer(source);
			pending.push({ source, target });
			return target;
		}
		if (ArrayBuffer.isView(source)) {
			const target = copyView(source, bufferCopy(source.buffer), isDetachedBuffer(source.buffer));
			pending.push({ source, target });
			return target;
		}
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

	return (values: readonly unknown[]) => {
		const results = values.map(clone);
		while (pending.length) {
			const { source, target } = pending.pop() as (typeof pending)[number];
			populate(source, target, clone);
		}
		for (const buffer of toDetach) structuredClone(buffer, { transfer: [buffer] });
		toDetach.length = /* Exact arithmetic: clear completed detach queue. */ 0;
		return results;
	};
}

function freezeClosure(objects: readonly object[], external?: WeakSet<object>) {
	for (const value of objects) {
		if (external?.has(value)) continue;
		if (Array.isArray(value) || record(value)) Object.freeze(value);
	}
}

export function detachOutput<T>(value: T, options: DetachOptions = {}): DetachedOutput<T> {
	if (!isReference(value)) return { value, hasClosure: false, unfreezableClosure: false };
	const reused = options.reuse?.(value);
	if (reused) return { value: reused as T, hasClosure: false, unfreezableClosure: false };
	const { hasClosure, unfreezableClosure, intact: intactList } = classifyClosureGraph(value);
	if (hasClosure) {
		freezeClosure(intactList, options.external);
		for (const entry of intactList) options.copied?.(entry, entry);
		return { value, hasClosure: true, unfreezableClosure };
	}
	return {
		value: createDataCloner(options)([value])[0] as T,
		hasClosure: false,
		unfreezableClosure: false
	};
}

export function detachOutputs(
	values: readonly unknown[],
	external?: WeakSet<object>,
	copied?: (source: object, copy: object) => void
): unknown[] {
	const intact = new WeakSet<object>();
	for (const value of values) {
		if (!isReference(value)) continue;
		const { intact: intactList } = classifyClosureGraph(value);
		if (!intactList.length) continue;
		freezeClosure(intactList, external);
		for (const entry of intactList) intact.add(entry);
	}
	return createDataCloner({
		reuse: (value) => (intact.has(value) ? value : undefined),
		copied
	})(values);
}
