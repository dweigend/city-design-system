import type { Vec2 } from '../geometry';

type IntegerPoint = readonly [bigint, bigint];
export type Vertex = readonly [x: bigint, y: bigint, denominator: bigint];
type RadicalLine = readonly [x: bigint, y: bigint, offset: bigint];
type IntegerSite = Readonly<{ at: IntegerPoint; radius: bigint }>;

const twice = /* Exact arithmetic: linear coefficient of squared power distance. */ 2n;
const binary = /* Exact arithmetic: binary radix. */ 2;
const fractionBits = /* Exact arithmetic: binary64 fraction bits. */ 52;
const minExponent = /* Exact arithmetic: binary64 subnormal unit. */ -1074;

function readRadicalLine(a: IntegerSite, b: IntegerSite): RadicalLine {
	const [ax, ay] = a.at;
	const [bx, by] = b.at;
	const dx = bx - ax;
	const dy = by - ay;
	const offset = dx * (bx + ax) + dy * (by + ay) + (a.radius - b.radius) * (a.radius + b.radius);
	return [twice * dx, twice * dy, offset];
}

function side([a, b, c]: RadicalLine, [x, y, denominator]: Vertex): bigint {
	return a * x + b * y - c * denominator;
}

function gcd(a: bigint, b: bigint): bigint {
	while (b !== 0n) [a, b] = [b, a % b];
	return a < 0n ? -a : a;
}

function intersection(a: Vertex, b: Vertex, sa: bigint, sb: bigint): Vertex {
	const x = sb * a[0] - sa * b[0];
	const y = sb * a[1] - sa * b[1];
	const denominator = sb * a[2] - sa * b[2];
	const divisor = gcd(gcd(x, y), denominator) * (denominator < 0n ? -1n : 1n);
	// A reduced fraction gives the same vertex even when another cell reaches it through
	// a different clipping line, as happens where three or more cells meet.
	return [x / divisor, y / divisor, denominator / divisor];
}

export function createRadicalClipper(first: IntegerSite, second: IntegerSite) {
	const line = readRadicalLine(first, second);
	const intersections = new Map<string, Vertex>();
	function readIntersection(a: Vertex, b: Vertex, sa: bigint, sb: bigint): Vertex {
		// Sort segment endpoints by their actual rational coordinates.
		const order = a[0] * b[2] - b[0] * a[2] || a[1] * b[2] - b[1] * a[2];
		if (order > 0n) return readIntersection(b, a, sb, sa);
		const key = a.join(',') + '/' + b.join(',');
		const shared = intersections.get(key);
		if (shared) return shared;
		const vertex = intersection(a, b, sa, sb);
		intersections.set(key, vertex);
		return vertex;
	}
	return (ring: readonly Vertex[], keepPositive: boolean): Vertex[] => {
		const fragment: Vertex[] = [];
		for (const [index, a] of ring.entries()) {
			const b = ring[(index + 1) % ring.length];
			const sa = side(line, a);
			const sb = side(line, b);
			if (keepPositive ? sa >= 0n : sa <= 0n) fragment.push(a);
			if (sa * sb < 0n) fragment.push(readIntersection(a, b, sa, sb));
		}
		return fragment;
	};
}

function roundCoordinate(numerator: bigint, denominator: bigint, exponent: number): number {
	if (numerator === 0n) return 0;
	const magnitude = numerator < 0n ? -numerator : numerator;
	const difference = magnitude.toString(binary).length - denominator.toString(binary).length;
	const belowPower =
		difference < 0
			? magnitude << BigInt(-difference) < denominator
			: magnitude < denominator << BigInt(difference);
	const unit = Math.max(minExponent, exponent + difference - Number(belowPower) - fractionBits);
	const shift = exponent - unit;
	const dividend = shift >= 0 ? magnitude << BigInt(shift) : magnitude;
	const divisor = shift < 0 ? denominator << BigInt(-shift) : denominator;
	const quotient = dividend / divisor;
	const remainder = twice * (dividend % divisor);
	const roundUp = remainder > divisor || (remainder === divisor && quotient % twice !== 0n);
	const rounded = Number(quotient + BigInt(roundUp)) * binary ** unit;
	return numerator < 0n ? -rounded : rounded;
}

export function readVertex([x, y, denominator]: Vertex, exponent: number): Vec2 {
	return [roundCoordinate(x, denominator, exponent), roundCoordinate(y, denominator, exponent)];
}
