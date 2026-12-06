import { expect, test } from 'bun:test';
import { readDyadicIntegers, type Vec2 } from '../geometry';
import { createSpectreTiling } from './index';
import { outline } from './spectre-test-outline';

type Fraction = readonly [bigint, bigint];
type Point = readonly [bigint, bigint];

const zero: Fraction = [0n, 1n];
const one: Fraction = [1n, 1n];

function fraction(n: bigint, d: bigint): Fraction {
	let [a, b] = [n, d];
	while (b !== 0n) [a, b] = [b, a % b];
	const divisor = a < 0n === d < 0n ? a : -a;
	return [n / divisor, d / divisor];
}

function add([a, b]: Fraction, [c, d]: Fraction): Fraction {
	return fraction(a * d + b * c, b * d);
}

function compare([a, b]: Fraction, [c, d]: Fraction): number {
	const sign = a * d - b * c;
	return sign < 0n ? -1 : Number(sign > 0n);
}

function interpolate(a: bigint, delta: bigint, [n, d]: Fraction): Fraction {
	return [a * d + delta * n, d];
}

function clamp([n, d]: Fraction, limit: bigint): Fraction {
	if (n < 0n) return zero;
	return n > limit * d ? [limit, 1n] : [n, d];
}

function doubledAreaContribution([x, y]: Point, [u, v]: Point, width: bigint, height: bigint) {
	if (x === u) return zero;
	const dx = u - x;
	const dy = v - y;
	const cuts = [zero, one, fraction(-x, dx), fraction(width - x, dx)];
	if (dy !== 0n) cuts.push(fraction(-y, dy), fraction(height - y, dy));
	const parameters = cuts
		.filter((t) => compare(t, zero) >= 0 && compare(t, one) <= 0)
		.sort(compare);
	let area = zero;
	for (const [i, start] of parameters.slice(0, -1).entries()) {
		const end = parameters[i + 1];
		const [n, d] = add(end, [-start[0], start[1]]);
		const [position, unit] = interpolate(x, dx, start);
		const [nextPosition, nextUnit] = interpolate(x, dx, end);
		if (position < 0n || position > width * unit) continue;
		if (nextPosition < 0n || nextPosition > width * nextUnit) continue;
		const [sum, divisor] = add(
			clamp(interpolate(y, dy, start), height),
			clamp(interpolate(y, dy, end), height)
		);
		area = add(area, fraction(-dx * n * sum, d * divisor));
	}
	return area;
}

test('the exact sum of clipped subdivided Spectre areas fills an interior rectangle', () => {
	const outer = { min: [21, -32], max: [42, -16] } as const;
	const corners: Vec2[] = [
		[23, -30],
		[40, -18]
	];
	const rings = createSpectreTiling(outer, 1.25).map(({ edges }) => outline(edges, 16));
	const { integers } = readDyadicIntegers([...corners, ...rings.flat()].flat());
	const [left, bottom, right, top] = integers;
	const width = right - left;
	const height = top - bottom;
	let coordinate = corners.flat().length;
	let sum = zero;
	for (const ring of rings) {
		const points = ring.map(
			() => [integers[coordinate++] - left, integers[coordinate++] - bottom] as const
		);
		for (const [i, point] of points.entries()) {
			// Green's theorem: integrate -y dx on the clipped boundary. Vertical rectangle
			// edges contribute zero and clamping accounts for the horizontal rectangle edges.
			sum = add(
				sum,
				doubledAreaContribution(point, points[(i + 1) % points.length], width, height)
			);
		}
	}
	expect(sum).toEqual([2n * width * height, 1n]);
});
