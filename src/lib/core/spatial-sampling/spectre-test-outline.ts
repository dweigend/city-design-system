import type { Vec2 } from '../geometry';
import type { SpectreEdge } from './index';

const coefficient = /* Exact arithmetic: cubic Bernstein coefficient. */ 3;

export function compare([x, y]: Vec2, [u, v]: Vec2): number {
	return x - u || y - v;
}

function readCurve({ start, controlA, controlB, end }: SpectreEdge, t: number): Vec2 {
	// Evaluate shared cubics in one direction so the test mesh has exactly matching edges.
	if (compare(start, end) > 0)
		return readCurve({ start: end, controlA: controlB, controlB: controlA, end: start }, 1 - t);
	const s = 1 - t;
	const at = (i: number) =>
		s ** coefficient * start[i] +
		coefficient * s ** 2 * t * controlA[i] +
		coefficient * s * t ** 2 * controlB[i] +
		t ** coefficient * end[i];
	const [x, y] = /* Exact arithmetic: XY axis indices. */ [0, 1];
	return [at(x), at(y)];
}

export function outline(edges: readonly SpectreEdge[], subdivisions: number): Vec2[] {
	return edges.flatMap((edge) =>
		Array.from({ length: subdivisions }, (_, i) => readCurve(edge, i / subdivisions))
	);
}
