const xyz = /* Exact arithmetic: components per source point. */ 3;
const zAxis = /* Exact arithmetic: Z component of a point. */ 2;
const doubling = /* Exact arithmetic: double the table size to stay below half load. */ 2;

export function weldVertices(positions: ArrayLike<number>, units: number) {
	const count = positions.length / xyz;
	// Each numeric pair key must stay below 2^53. The table uses 32-bit slots as well.
	const limit = /* Exact arithmetic: square of 2^26 fits in a safe integer. */ 2 ** 26;
	if (count > limit) throw new RangeError('Too many vertices to index drawing edges');
	let capacity = 1;
	while (capacity < count * doubling) capacity *= doubling;
	const slots = new Uint32Array(capacity);
	const mask = capacity - 1;
	const welded = new Uint32Array(count);
	const xPrime = /* Exact arithmetic: coordinate hash multiplier. */ 73856093;
	const yPrime = /* Exact arithmetic: coordinate hash multiplier. */ 19349663;
	const zPrime = /* Exact arithmetic: coordinate hash multiplier. */ 83492791;
	for (let i = 0; i < count; i++) {
		const at = i * xyz;
		const x = Math.round(positions[at] * units);
		const y = Math.round(positions[at + 1] * units);
		const z = Math.round(positions[at + zAxis] * units);
		let slot = (Math.imul(x, xPrime) ^ Math.imul(y, yPrime) ^ Math.imul(z, zPrime)) & mask;
		for (;;) {
			const stored = slots[slot];
			if (!stored) {
				slots[slot] = i + 1;
				welded[i] = i;
				break;
			}
			const first = (stored - 1) * xyz;
			if (
				x === Math.round(positions[first] * units) &&
				y === Math.round(positions[first + 1] * units) &&
				z === Math.round(positions[first + zAxis] * units)
			) {
				welded[i] = stored - 1;
				break;
			}
			slot = (slot + 1) & mask;
		}
	}
	return welded;
}
