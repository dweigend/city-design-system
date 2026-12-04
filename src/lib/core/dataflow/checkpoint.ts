import { Random, type RandomState } from '../random';
import { encodeKey } from '../ref';
import { canonicalJson, compareText } from './document';
import type { GraphContinuation, NodeExecutionContext, RunKey } from './types';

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
