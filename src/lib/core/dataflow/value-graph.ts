import { compareText, record } from './document';

type ViewType = {
	name: string;
	prototype: object;
	new (buffer: ArrayBuffer, offset: number, length: number): ArrayBufferView;
};

const viewTypes: readonly ViewType[] = [
	DataView,
	Int8Array,
	Uint8Array,
	Uint8ClampedArray,
	Int16Array,
	Uint16Array,
	Int32Array,
	Uint32Array,
	Float32Array,
	Float64Array,
	BigInt64Array,
	BigUint64Array,
	...(typeof Float16Array === 'undefined' ? [] : [Float16Array])
];

export function isReference(value: unknown): value is object {
	return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

export function plainFields(value: object) {
	return Reflect.ownKeys(value)
		.filter(
			(key) =>
				!ArrayBuffer.isView(value) ||
				value instanceof DataView ||
				typeof key !== 'string' ||
				!/^\d+$/.test(key) ||
				String(Number(key)) !== key
		)
		.map(
			(key) => [key, Object.getOwnPropertyDescriptor(value, key) as PropertyDescriptor] as const
		);
}

function attached(value: ArrayBufferLike): boolean {
	if (Object.getPrototypeOf(value) !== ArrayBuffer.prototype) return false;
	try {
		new DataView(value as ArrayBuffer);
		return true;
	} catch {
		return false;
	}
}

function viewType(value: ArrayBufferView) {
	return viewTypes.find((type) => Object.getPrototypeOf(value) === type.prototype);
}

export function isPlainContainer(value: object): boolean {
	const prototype: unknown = Object.getPrototypeOf(value);
	if (Array.isArray(value)) return prototype === Array.prototype;
	if (ArrayBuffer.isView(value)) return !!viewType(value) && attached(viewBuffer(value));
	if (prototype === ArrayBuffer.prototype) return attached(value as ArrayBuffer);
	return record(value) || ordinaryContainers.has(prototype);
}

const ordinaryContainers = new Set<unknown>([Map.prototype, Set.prototype]);

export function mapEntries(value: Map<unknown, unknown>) {
	return Map.prototype.entries.call(value) as IterableIterator<[unknown, unknown]>;
}

export function setValues(value: Set<unknown>) {
	return Set.prototype.values.call(value) as IterableIterator<unknown>;
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;

function viewField(source: ArrayBufferView, name: string): unknown {
	return Reflect.get(
		source instanceof DataView ? DataView.prototype : typedArrayPrototype,
		name,
		source
	);
}

export function viewBuffer(value: ArrayBufferView): ArrayBuffer {
	return viewField(value, 'buffer') as ArrayBuffer;
}

function content(value: object): unknown[] {
	if (value instanceof Map) return [...mapEntries(value)].flatMap(([key, entry]) => [key, entry]);
	if (value instanceof Set) return [...setValues(value)];
	if (ArrayBuffer.isView(value)) return [viewBuffer(value)];
	return [];
}

function children(value: object) {
	const fields = plainFields(value).sort(([a], [b]) => compareText(String(a), String(b)));
	return [...content(value), ...fields.map(([, descriptor]): unknown => descriptor.value)];
}

export function reachableObjects(roots: readonly unknown[]): object[] {
	const seen = new WeakSet<object>();
	const pending = [...roots].reverse();
	const objects: object[] = [];
	while (pending.length) {
		const value = pending.pop();
		if (!isReference(value) || seen.has(value)) continue;
		seen.add(value);
		objects.push(value);
		const next = children(value);
		for (let i = next.length - 1; i >= 0; i--) pending.push(next[i]);
	}
	return objects;
}

function isPlainValue(value: unknown) {
	return typeof value !== 'symbol' && typeof value !== 'function';
}

export function isPlainData(root: unknown): boolean {
	try {
		const seen = new WeakSet<object>();
		const pending = [root];
		while (pending.length) {
			const value = pending.pop();
			if (!isPlainValue(value)) return false;
			if (!isReference(value) || seen.has(value)) continue;
			if (!isPlainContainer(value)) return false;
			seen.add(value);
			for (const entry of content(value)) pending.push(entry);
			for (const [, descriptor] of plainFields(value)) {
				if (!('value' in descriptor)) return false;
				pending.push(descriptor.value);
			}
		}
		return true;
	} catch {
		return false;
	}
}

export function allocateClone(source: object, buffer: (value: ArrayBuffer) => ArrayBuffer): object {
	if (Array.isArray(source)) return [];
	if (source instanceof Map) return new Map<unknown, unknown>();
	if (source instanceof Set) return new Set<unknown>();
	if (ArrayBuffer.isView(source)) return cloneView(source, buffer(viewBuffer(source)));
	return Object.create(Object.getPrototypeOf(source) as object | null) as object;
}

function cloneView(source: ArrayBufferView, buffer: ArrayBuffer): ArrayBufferView {
	const { name, offset, length } = describeView(source);
	return createView(name, buffer, offset, length);
}

export function describeView(source: ArrayBufferView) {
	const Type = viewType(source);
	if (!Type) throw new TypeError('Expected a standard buffer view');
	const length = viewField(source, source instanceof DataView ? 'byteLength' : 'length') as number;
	return { name: Type.name, offset: viewField(source, 'byteOffset') as number, length };
}

export function createView(name: unknown, buffer: ArrayBuffer, offset: number, length: number) {
	const Type = viewTypes.find((type) => type.name === name);
	if (!Type) throw new TypeError('Unknown buffer view type');
	return new Type(buffer, offset, length);
}

export function populateClone(source: object, target: object, clone: (value: unknown) => unknown) {
	if (source instanceof Map && target instanceof Map)
		for (const [key, value] of mapEntries(source)) target.set(clone(key), clone(value));
	if (source instanceof Set && target instanceof Set)
		for (const value of setValues(source)) target.add(clone(value));
	for (const [key, descriptor] of plainFields(source)) {
		descriptor.value = clone(descriptor.value);
		Object.defineProperty(target, key, descriptor);
	}
	if (!Object.isExtensible(source)) Object.preventExtensions(target);
}
