import { record } from './document';

export function detachOutput<T>(value: T): T {
	const copies = new WeakMap<object, object>();

	function copyBuffer(source: ArrayBufferLike): ArrayBufferLike {
		const existing = copies.get(source);
		if (existing) return existing as ArrayBufferLike;
		const copy = source.slice(0);
		copies.set(source, copy);
		return copy;
	}

	function copyView(source: ArrayBufferView) {
		const buffer = copyBuffer(source.buffer);
		if (source instanceof DataView)
			return new DataView(buffer, source.byteOffset, source.byteLength);
		const array = source as ArrayBufferView & { length: number };
		const Type = array.constructor as new (
			buffer: ArrayBufferLike,
			offset: number,
			length: number
		) => ArrayBufferView;
		return new Type(buffer, array.byteOffset, array.length);
	}

	function copyRecord(source: object, copy: object) {
		copies.set(source, copy);
		const frozen = Object.isFrozen(source);
		let changed = false;
		for (const key of Reflect.ownKeys(source)) {
			const descriptor = Object.getOwnPropertyDescriptor(source, key) as PropertyDescriptor;
			if ('value' in descriptor) {
				const original: unknown = descriptor.value;
				descriptor.value = clone(original);
				changed ||= !Object.is(descriptor.value, original);
			}
			Object.defineProperty(copy, key, descriptor);
		}
		// Immutable records can keep their identity with objects returned by lookup methods.
		if (frozen && !changed) {
			copies.set(source, source);
			return source;
		}
		if (!Object.isExtensible(source)) Object.preventExtensions(copy);
		return copy;
	}

	function copyCollection(source: object): object {
		if (source instanceof Map) {
			const copy = new Map<unknown, unknown>();
			copies.set(source, copy);
			for (const [key, entry] of source) copy.set(clone(key), clone(entry));
			return copy;
		}
		if (source instanceof Set) {
			const copy = new Set<unknown>();
			copies.set(source, copy);
			for (const entry of source) copy.add(clone(entry));
			return copy;
		}
		return copyContainer(source);
	}

	function copyContainer(source: object): object {
		if (ArrayBuffer.isView(source)) return copyView(source);
		if (source instanceof ArrayBuffer) return copyBuffer(source);
		if (typeof SharedArrayBuffer !== 'undefined' && source instanceof SharedArrayBuffer)
			return copyBuffer(source);
		if (Array.isArray(source)) return copyRecord(source, []);
		if (record(source))
			return copyRecord(
				source,
				Object.getPrototypeOf(source) === null ? (Object.create(null) as object) : {}
			);
		// Opaque instances may hold private slots used by their methods.
		return source;
	}

	function clone(entry: unknown): unknown {
		if (entry === null || typeof entry !== 'object') return entry;
		const existing = copies.get(entry);
		if (existing) return existing;
		const copy = copyCollection(entry);
		copies.set(entry, copy);
		return copy;
	}

	return clone(value) as T;
}
