const wordBits = /* Exact arithmetic: bits per Uint32 word. */ 32;

export function createBits(size: number): Uint32Array {
	return new Uint32Array(Math.ceil(size / wordBits));
}

export function addBit(bits: Uint32Array, index: number): void {
	bits[Math.floor(index / wordBits)] |= 1 << (index % wordBits);
}

export function* bitIndices(bits: Uint32Array): Iterable<number> {
	for (const [wordIndex, value] of bits.entries()) {
		let word = value;
		while (word !== 0) {
			const bit = wordBits - 1 - Math.clz32(word & -word);
			yield wordIndex * wordBits + bit;
			word = (word & (word - 1)) >>> 0;
		}
	}
}

export function intersects(a: Uint32Array, b: Uint32Array): boolean {
	return a.some((word, index) => (word & b[index]) !== 0);
}

export function equalBits(a: Uint32Array, b: Uint32Array): boolean {
	return a.every((word, index) => word === b[index]);
}

export function hasBit(bits: Uint32Array, index: number): boolean {
	return (bits[Math.floor(index / wordBits)] & (1 << (index % wordBits))) !== 0;
}
