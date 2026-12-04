import { list, record } from './document';
import {
	createView,
	describeView,
	isPlainContainer,
	mapEntries,
	plainFields,
	setValues,
	viewBuffer
} from './value-graph';

type Entry = { kind: string; data?: unknown; fields: unknown[]; extensible: boolean };

function packContents(
	value: object,
	pack: (value: unknown) => unknown
): Pick<Entry, 'kind' | 'data'> {
	if (Array.isArray(value)) return { kind: 'list' };
	if (value instanceof Map)
		return {
			kind: 'map',
			data: [...mapEntries(value)].map(([key, entry]) => [pack(key), pack(entry)])
		};
	if (value instanceof Set) return { kind: 'set', data: [...setValues(value)].map(pack) };
	if (value instanceof ArrayBuffer) return { kind: 'buffer', data: [...new Uint8Array(value)] };
	if (ArrayBuffer.isView(value))
		return { kind: 'view', data: { ...describeView(value), buffer: pack(viewBuffer(value)) } };
	if (record(value))
		return { kind: Object.getPrototypeOf(value) === null ? 'null-record' : 'record' };
	throw new TypeError('Operation needs a checkpoint codec for this value');
}

export function packContainer(value: object, pack: (value: unknown) => unknown): Entry {
	if (!isPlainContainer(value))
		throw new TypeError('Operation needs a checkpoint codec for this value');
	const fields = plainFields(value).map(([key, descriptor]) => {
		if (typeof key !== 'string' || !('value' in descriptor))
			throw new TypeError('Expected string-keyed checkpoint properties');
		const { enumerable, configurable, writable } = descriptor;
		return { key, value: pack(descriptor.value), enumerable, configurable, writable };
	});
	return { ...packContents(value, pack), fields, extensible: Object.isExtensible(value) };
}

export function readEntry(value: unknown): Entry {
	if (
		!record(value) ||
		typeof value.kind !== 'string' ||
		!Array.isArray(value.fields) ||
		typeof value.extensible !== 'boolean'
	)
		throw new TypeError('Invalid checkpoint container');
	return value as Entry;
}

export function allocate(entry: Entry): object | undefined {
	switch (entry.kind) {
		case 'list':
			return [];
		case 'map':
			return new Map<unknown, unknown>();
		case 'set':
			return new Set<unknown>();
		case 'record':
			return {};
		case 'null-record':
			return Object.create(null) as object;
		case 'buffer':
			return allocateBuffer(entry.data);
		case 'view':
			return undefined;
		default:
			throw new TypeError('Unknown checkpoint container');
	}
}

function allocateBuffer(data: unknown) {
	const maxByte = /* Exact arithmetic: greatest unsigned byte. */ 255;
	if (
		!list(data) ||
		!data.every(
			(byte) => typeof byte === 'number' && Number.isInteger(byte) && byte >= 0 && byte <= maxByte
		)
	)
		throw new TypeError('Invalid checkpoint buffer');
	return Uint8Array.from(data as readonly number[]).buffer;
}

export function allocateView(data: unknown, unpack: (value: unknown) => unknown) {
	if (!record(data) || typeof data.offset !== 'number' || typeof data.length !== 'number')
		throw new TypeError('Invalid checkpoint view');
	const buffer = unpack(data.buffer);
	if (!(buffer instanceof ArrayBuffer)) throw new TypeError('Expected checkpoint view buffer');
	return createView(data.name, buffer, data.offset, data.length);
}

function hydrateItems(target: object, data: unknown, unpack: (value: unknown) => unknown) {
	if (target instanceof Map) {
		if (!list(data)) throw new TypeError('Invalid checkpoint map');
		for (const pair of data) {
			if (!list(pair) || pair.length !== 2) throw new TypeError('Invalid checkpoint map entry');
			target.set(unpack(pair[0]), unpack(pair[1]));
		}
	}
	if (target instanceof Set) {
		if (!list(data)) throw new TypeError('Invalid checkpoint set');
		for (const value of data) target.add(unpack(value));
	}
}

function readField(field: unknown) {
	if (
		!record(field) ||
		typeof field.key !== 'string' ||
		typeof field.enumerable !== 'boolean' ||
		typeof field.configurable !== 'boolean' ||
		typeof field.writable !== 'boolean'
	)
		throw new TypeError('Invalid checkpoint property');
	return {
		key: field.key,
		value: field.value,
		enumerable: field.enumerable,
		configurable: field.configurable,
		writable: field.writable
	};
}

export function hydrate(
	target: object,
	{ data, fields, extensible }: Entry,
	unpack: (value: unknown) => unknown
) {
	hydrateItems(target, data, unpack);
	const seen = new Set<string>();
	for (const field of fields) {
		const { key, value, ...descriptor } = readField(field);
		if (seen.has(key)) throw new TypeError('Duplicate checkpoint property');
		seen.add(key);
		Object.defineProperty(target, key, { ...descriptor, value: unpack(value) });
	}
	if (!extensible) Object.preventExtensions(target);
}
