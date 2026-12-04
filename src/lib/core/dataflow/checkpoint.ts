import { Random, type RandomState } from '../random';
import { encodeKey } from '../ref';
import { canonicalJson, compareText, dataEntries, denseValues, list, record } from './document';
import type { GraphContinuation, NodeExecutionContext, RunKey } from './types';

const negativeZero = /* Exact arithmetic: preserve the sign in a snapshot. */ -0;

function scalar(value: unknown): value is string | number | boolean | null {
	return (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean' ||
		(typeof value === 'number' && Number.isFinite(value))
	);
}

export function pack(value: unknown, ancestors = new Set<object>()): unknown {
	if (value === undefined) return ['undefined'];
	if (Object.is(value, negativeZero)) return ['negative-zero'];
	if (scalar(value)) return value;
	if (typeof value !== 'object' || ancestors.has(value))
		throw new TypeError('Expected acyclic checkpoint data');
	ancestors.add(value);
	try {
		return packObject(value, ancestors);
	} finally {
		ancestors.delete(value);
	}
}

function packObject(value: object, ancestors: Set<object>): unknown {
	const encode = (entry: unknown) => pack(entry, ancestors);
	if (Array.isArray(value)) return ['list', denseValues(value).map(encode)];
	if (value instanceof Map)
		return ['map', [...value].map(([key, entry]) => [encode(key), encode(entry)])];
	if (record(value)) {
		const tag = Object.getPrototypeOf(value) === null ? 'null-record' : 'record';
		return [tag, dataEntries(value).map(([key, entry]) => [key, encode(entry)])];
	}
	throw new TypeError('Operation needs a checkpoint codec for this value');
}

export function unpack(value: unknown): unknown {
	if (!list(value)) {
		if (scalar(value)) return value;
		throw new TypeError('Invalid checkpoint value');
	}
	const [tag, data] = value;
	if (value.length === 1) {
		if (tag === 'undefined') return undefined;
		if (tag === 'negative-zero') return negativeZero;
	}
	if (value.length !== 2 || !list(data)) throw new TypeError('Invalid checkpoint payload');
	return unpackCollection(tag, data);
}

function unpackCollection(tag: unknown, data: readonly unknown[]): unknown {
	switch (tag) {
		case 'list':
			return data.map(unpack);
		case 'record':
		case 'null-record': {
			const value = Object.fromEntries(data.map((pair) => readPair(pair, fieldName)));
			if (tag === 'null-record') Object.setPrototypeOf(value, null);
			return value;
		}
		case 'map':
			return new Map(data.map((pair) => readPair(pair, unpack)));
		default:
			throw new TypeError('Unknown checkpoint tag');
	}
}

function fieldName(value: unknown): string {
	if (typeof value !== 'string') throw new TypeError('Expected a checkpoint field name');
	return value;
}

function readPair<K>(pair: unknown, key: (value: unknown) => K): [K, unknown] {
	const pairSize = /* Exact arithmetic: key and value in an entry. */ 2;
	if (!list(pair) || pair.length !== pairSize) throw new TypeError('Invalid checkpoint entry');
	return [key(pair[0]), unpack(pair[1])];
}

// FNV-1a over UTF-16 detects accidental edits to a portable checkpoint.
function checksum(value: Omit<GraphContinuation, 'checksum'>): string {
	let hash = /* Exact arithmetic: FNV-1a 64-bit offset basis. */ 0xcbf29ce484222325n;
	const data = canonicalJson(value);
	for (let i = 0; i < data.length; i++) {
		hash = BigInt.asUintN(
			/* Exact arithmetic: FNV-1a word width. */ 64,
			(hash ^ BigInt(data.charCodeAt(i))) *
				/* Exact arithmetic: FNV-1a 64-bit prime. */ 0x100000001b3n
		);
	}
	return hash.toString();
}

export function seal(value: Omit<GraphContinuation, 'checksum'>): GraphContinuation {
	return { ...value, checksum: checksum(value) };
}

export function verifyChecksum({ checksum: saved, ...value }: GraphContinuation): boolean {
	return typeof saved === 'string' && saved === checksum(value);
}

export function createContext(
	runKey: RunKey,
	saved: readonly (readonly [string, RandomState])[] = []
) {
	const root = Random.create({ seed: runKey.seed });
	const streams = new Map<string, Random>();
	function deriveRandom(address: string) {
		const existing = streams.get(address);
		if (existing) return existing;
		const stream = root.derive(encodeKey([runKey.nodeId, address]));
		streams.set(address, stream);
		return stream;
	}
	for (const [address, state] of saved) {
		if (typeof address !== 'string' || streams.has(address))
			throw new TypeError('Invalid stream key');
		const stream = deriveRandom(address);
		if (state.seed !== stream.seed) throw new TypeError('Random stream seed mismatch');
		stream.state = state;
		if (canonicalJson(state) !== canonicalJson(stream.state))
			throw new TypeError('Invalid random stream state');
	}
	const context: NodeExecutionContext = Object.freeze({
		runKey: Object.freeze(runKey),
		deriveRandom
	});
	return {
		context,
		snapshot: () =>
			[...streams]
				.sort(([a], [b]) => compareText(a, b))
				.map(([address, stream]) => [address, stream.state] as const)
	};
}
