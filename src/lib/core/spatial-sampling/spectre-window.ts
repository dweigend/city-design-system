import type { Vec2 } from '../geometry';
import type { SpectreBounds, SpectreEdge, SpectreTile } from './spectre-types';

type Cubic = readonly [number, number, number, number];
type Interval = readonly [number, number];

const twice = /* Exact arithmetic: quadratic coefficient. */ 2;
const lowerBound = /* Exact arithmetic: lower bound in window-relative coordinates. */ 0;

function evaluate([a, b, c, d]: Cubic, t: number): number {
	const interpolate = (p: number, q: number) => p + t * (q - p);
	if (t === 1) return d;
	const ab = interpolate(a, b);
	const bc = interpolate(b, c);
	const cd = interpolate(c, d);
	return interpolate(interpolate(ab, bc), interpolate(bc, cd));
}

function extrema([a, b, c, d]: Cubic): number[] {
	const scale = Math.max(Math.abs(b - a), Math.abs(c - b), Math.abs(d - c));
	if (scale === 0) return [];
	const u = (b - a) / scale;
	const v = (c - b) / scale;
	const w = (d - c) / scale;
	const quadratic = u - twice * v + w;
	const linear = v - u;
	if (quadratic === 0) return linear === 0 ? [] : [-u / (twice * linear)];
	const discriminant = linear * linear - quadratic * u;
	if (discriminant < 0) return [];
	const root = -linear - (linear < 0 ? -1 : 1) * Math.sqrt(discriminant);
	return root === 0 ? [-linear / quadratic] : [root / quadratic, u / root];
}

function parameterAt(
	axis: Cubic,
	value: number,
	[start, end]: Interval,
	increasing: boolean
): number {
	if (evaluate(axis, start) === value) return start;
	if (evaluate(axis, end) === value) return end;
	let left = start;
	let right = end;
	// Each span is monotone. Stop when no Float64 parameter lies between the bracket ends.
	for (;;) {
		const mid = left + (right - left) / twice;
		if (mid === left || mid === right) return mid;
		const at = evaluate(axis, mid);
		if (at === value) return mid;
		if (at < value === increasing) left = mid;
		else right = mid;
	}
}

function clipAxis(axis: Cubic, limit: number, span: Interval): Interval | undefined {
	const [start, end] = span;
	const a = evaluate(axis, start);
	const b = evaluate(axis, end);
	if (a <= b) {
		if (b < 0 || a > limit) return;
		return [
			a < 0 ? parameterAt(axis, lowerBound, span, true) : start,
			b > limit ? parameterAt(axis, limit, span, true) : end
		];
	}
	if (a < 0 || b > limit) return;
	return [
		a > limit ? parameterAt(axis, limit, span, false) : start,
		b < 0 ? parameterAt(axis, lowerBound, span, false) : end
	];
}

function ordinates({ start, controlA, controlB, end }: SpectreEdge, origin: Vec2) {
	const reverse = (start[0] - end[0] || start[1] - end[1]) > 0;
	const points = reverse ? [end, controlB, controlA, start] : [start, controlA, controlB, end];
	const [a, b, c, d] = points;
	const axis = (i: number): Cubic => [
		a[i] - origin[i],
		b[i] - origin[i],
		c[i] - origin[i],
		d[i] - origin[i]
	];
	const [x, y] = /* Exact arithmetic: XY axis indices. */ [0, 1];
	return [axis(x), axis(y)] as const;
}

function spansAt(cuts: readonly number[]): Interval[] {
	const interior = [...new Set(cuts.filter((t) => t > 0 && t < 1))].sort((a, b) => a - b);
	const parameters = /* Exact arithmetic: parameter domain including endpoints. */ [
		0,
		...interior,
		1
	];
	return parameters.slice(1).map((end, i) => [parameters[i], end]);
}

function edgeMeets(x: Cubic, y: Cubic, width: number, height: number): boolean {
	if (Math.max(...x) < 0 || Math.min(...x) > width) return false;
	if (Math.max(...y) < 0 || Math.min(...y) > height) return false;
	// Split both polynomials at their extrema, then clip their common parameter interval.
	return spansAt([...extrema(x), ...extrema(y)]).some((span) => {
		const horizontal = clipAxis(x, width, span);
		const vertical = clipAxis(y, height, span);
		return (
			horizontal !== undefined &&
			vertical !== undefined &&
			horizontal[0] <= vertical[1] &&
			vertical[0] <= horizontal[1]
		);
	});
}

function crossesRay(x: Cubic, y: Cubic): number {
	let crossings = 0;
	for (const span of spansAt(extrema(y))) {
		const a = evaluate(y, span[0]);
		const b = evaluate(y, span[1]);
		if (a > 0 === b > 0) continue;
		const t = parameterAt(y, lowerBound, span, a < b);
		if (evaluate(x, t) > 0) crossings++;
	}
	return crossings;
}

export function meetsSpectreWindow(tile: SpectreTile, { min, max }: SpectreBounds): boolean {
	const width = max[0] - min[0];
	const height = max[1] - min[1];
	let crossings = 0;
	for (const edge of tile.edges) {
		const [x, y] = ordinates(edge, min);
		if (edgeMeets(x, y, width, height)) return true;
		crossings += crossesRay(x, y);
	}
	// Without a boundary intersection the whole window is on one side of the tile's ring.
	return crossings % twice !== 0;
}
