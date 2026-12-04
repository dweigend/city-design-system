import { record } from './document';
import { isReference, objectChildren, reachableObjects } from './value-graph';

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

function isMutableContainer(value: object): boolean {
	return (
		value instanceof Map || value instanceof Set || isBuffer(value) || ArrayBuffer.isView(value)
	);
}

function ownClosureBearing(value: object): boolean {
	if (typeof value === 'function') return true;
	if (isMutableContainer(value)) return false;
	if (!Array.isArray(value) && !record(value)) return true;
	for (const key of Reflect.ownKeys(value)) {
		const descriptor = Object.getOwnPropertyDescriptor(value, key);
		if (!descriptor) continue;
		if (!('value' in descriptor) || typeof descriptor.value === 'function') return true;
	}
	return false;
}

function ancestorsOfContainers(
	all: readonly object[],
	targets: readonly object[],
	protectedSet: WeakSet<object>
) {
	const cloneSet = new WeakSet<object>(targets);
	if (!targets.length) return cloneSet;
	const parents = new Map<object, object[]>();
	for (const parent of all) {
		for (const child of objectChildren(parent)) {
			if (!isReference(child)) continue;
			let list = parents.get(child);
			if (!list) {
				list = [];
				parents.set(child, list);
			}
			list.push(parent);
		}
	}
	const queue = [...targets];
	while (queue.length) {
		const current = queue.pop() as object;
		for (const parent of parents.get(current) ?? []) {
			if (protectedSet.has(parent) || cloneSet.has(parent)) continue;
			cloneSet.add(parent);
			queue.push(parent);
		}
	}
	return cloneSet;
}

function classifyClosureGraph(root: unknown, external?: WeakSet<object>) {
	const all = reachableObjects([root]);
	const closureRoots = all.filter(ownClosureBearing);
	if (!closureRoots.length)
		return { hasClosure: false, unfreezableClosure: false, intact: [] as object[] };
	const directClosure = reachableObjects(closureRoots);
	const directSet = new WeakSet<object>(directClosure);
	const unfreezableClosure = directClosure.some(
		(entry) => !external?.has(entry) && isMutableContainer(entry)
	);
	const siblingContainers = all.filter(
		(entry) => !directSet.has(entry) && !external?.has(entry) && isMutableContainer(entry)
	);
	const toClone = ancestorsOfContainers(all, siblingContainers, directSet);
	const intact = all.filter((entry) => !toClone.has(entry));
	return { hasClosure: true, unfreezableClosure, intact };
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
	const {
		hasClosure,
		unfreezableClosure,
		intact: intactList
	} = classifyClosureGraph(value, options.external);
	freezeClosure(intactList, options.external);
	const intact = new WeakSet<object>(intactList);
	for (const entry of intactList) options.copied?.(entry, entry);
	const clone = createDataCloner({
		reuse: (source) => options.reuse?.(source) ?? (intact.has(source) ? source : undefined),
		copied: options.copied
	});
	return { value: clone(value) as T, hasClosure, unfreezableClosure };
}

export function detachOutputs(values: readonly unknown[], external?: WeakSet<object>): unknown[] {
	const intact = new WeakSet<object>();
	for (const value of values) {
		if (!isReference(value)) continue;
		const { intact: intactList } = classifyClosureGraph(value, external);
		if (!intactList.length) continue;
		freezeClosure(intactList, external);
		for (const entry of intactList) intact.add(entry);
	}
	const clone = createDataCloner({ reuse: (value) => (intact.has(value) ? value : undefined) });
	return values.map(clone);
}
