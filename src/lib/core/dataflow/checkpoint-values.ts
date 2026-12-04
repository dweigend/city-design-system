import { allocate, allocateView, hydrate, packContainer, readEntry } from './checkpoint-containers';
import { list, record } from './document';
import { isPlainData, isReference } from './value-graph';

type NodeReference = readonly [completedIndex: number, objectIndex: number];

const negativeZero = /* Exact arithmetic: preserve the sign in a snapshot. */ -0;

export function createCheckpointWriter(prefix: readonly object[]) {
	const objects: unknown[] = [];
	const references = new WeakMap(prefix.map((value, id) => [value, id] as const));
	const pending: { value: object; index: number }[] = [];
	const nodeReferences = new WeakMap<object, NodeReference>();

	function reference(value: object) {
		const existing = references.get(value);
		if (existing !== undefined && existing < prefix.length) return { $ref: existing };
		const owned = nodeReferences.get(value);
		if (owned) return { $nodeRef: owned };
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
	function registerNode(index: number, values: readonly object[]) {
		for (const [objectIndex, value] of values.entries())
			if (!nodeReferences.has(value)) nodeReferences.set(value, [index, objectIndex]);
	}
	return { objects, pack, registerNode };
}

function referenceIndex(value: unknown, length: number): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value >= length)
		throw new TypeError('Invalid checkpoint reference index');
	return value;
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
	const references: (object | undefined)[] = entries.map(() => undefined);
	const codecNodes = new Map<number, readonly object[]>();
	const pending: number[] = [];
	let currentNodeIndex = 0;

	function nodeReference(value: unknown) {
		if (!list(value) || value.length !== 2)
			throw new TypeError('Invalid checkpoint node reference');
		const node = referenceIndex(value[0], currentNodeIndex);
		const values = codecNodes.get(node);
		if (!values) throw new TypeError('Unknown checkpoint codec node');
		return values[referenceIndex(value[1], values.length)];
	}

	function reference(value: object, readView: (index: number) => object): object {
		if (!record(value) || Object.keys(value).length !== 1)
			throw new TypeError('Invalid checkpoint reference');
		if (Object.hasOwn(value, '$nodeRef')) return nodeReference(value.$nodeRef);
		const index = referenceIndex(value.$ref, prefix.length + entries.length);
		if (index < prefix.length) return prefix[index];
		const local = index - prefix.length;
		return references[local] ?? remember(local, allocate(entries[local]) ?? readView(local));
	}

	function remember(index: number, value: object) {
		// Once allocated, the shell is visible to cycles and is queued for hydration only once.
		references[index] = value;
		pending.push(index);
		return value;
	}

	function buffer(value: unknown) {
		if (!isReference(value)) throw new TypeError('Expected checkpoint view buffer reference');
		return reference(value, () => {
			throw new TypeError('A checkpoint view requires a buffer');
		});
	}

	function decode(value: unknown): unknown {
		if (list(value)) return readScalar(value);
		if (isReference(value))
			return reference(value, (index) => allocateView(entries[index].data, buffer));
		if (isPlainData(value)) return value;
		throw new TypeError('Invalid checkpoint value');
	}

	function unpack(value: unknown, index: number): unknown {
		currentNodeIndex = index;
		const result = decode(value);
		while (pending.length) {
			const next = pending.pop() as number;
			hydrate(references[next] as object, entries[next], decode);
		}
		return result;
	}

	return {
		unpack,
		registerNode: (index: number, values: readonly object[]) => codecNodes.set(index, values)
	};
}
