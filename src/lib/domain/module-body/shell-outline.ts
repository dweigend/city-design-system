import { FillRule, union, type Paths64 } from 'clipper2-ts';
import { defaults } from '../../../config/module-body';
import { distance, type Vec2 } from '../../core/geometry';

const turn = /* Exact arithmetic: one full revolution. */ 2 * Math.PI;
export const one = /* Exact arithmetic: unit weight. */ 1;
export const half = /* Exact arithmetic: midpoint weight. */ 0.5;
export const minFacets = /* Exact arithmetic: fewest planes that bound a plan. */ 3;

export const cross = (o: Vec2, a: Vec2, b: Vec2) =>
	(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
export const at = <T>(ring: readonly T[], index: number) =>
	ring[(index + ring.length) % ring.length];

function signedArea(ring: readonly Vec2[]) {
	return (
		ring.reduce((total, a, i) => total + a[0] * at(ring, i + 1)[1] - at(ring, i + 1)[0] * a[1], 0) *
		half
	);
}

/** Circumscribes points by planes at equally spaced azimuths from local +X, each moved out by
 * the clearance from its extreme projection. Vertices run counterclockwise. */
export function readFacetOutline(points: readonly Vec2[], offsetM: number, facets: number) {
	const normals = Array.from({ length: facets }, (_, k): Vec2 => {
		const angle = (turn * k) / facets;
		return [Math.cos(angle), Math.sin(angle)];
	});
	const reach = normals.map(
		([x, y]) => Math.max(...points.map(([px, py]) => x * px + y * py)) + offsetM
	);
	return normals.map(([ax, ay], k): Vec2 => {
		const [bx, by] = at(normals, k + 1);
		const [da, db] = [reach[k], at(reach, k + 1)];
		const det = ax * by - ay * bx;
		return [(da * by - db * ay) / det, (ax * db - bx * da) / det];
	});
}

function unionOutlines(outlines: readonly (readonly Vec2[])[]): Vec2[] {
	const q = defaults.shellQuantumM;
	const [ox, oy] = outlines[0][0];
	const paths: Paths64 = outlines.map((ring) =>
		ring.map(([x, y]) => ({ x: Math.round((x - ox) / q), y: Math.round((y - oy) / q) }))
	);
	const merged = union(paths, FillRule.NonZero);
	if (merged.length !== 1) throw new RangeError('Shell cores must form one connected outline');
	const ring = merged[0].map(({ x, y }): Vec2 => [ox + x * q, oy + y * q]);
	return signedArea(ring) < 0 ? ring.toReversed() : ring;
}

function lineMeet(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | undefined {
	const r: Vec2 = [b[0] - a[0], b[1] - a[1]];
	const s: Vec2 = [d[0] - c[0], d[1] - c[1]];
	const det = r[0] * s[1] - r[1] * s[0];
	if (Math.abs(det) <= defaults.shellQuantumM) return undefined;
	const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / det;
	return t > one ? [a[0] + t * r[0], a[1] + t * r[1]] : undefined;
}

/** One growing step: drops a straight or shallow re-entrant vertex, or replaces a short convex
 * edge by the meeting point of its neighbours. Every step only adds area. */
function growStep(ring: readonly Vec2[]): Vec2[] | undefined {
	const n = ring.length;
	const reflex = (i: number) => cross(at(ring, i - 1), at(ring, i), at(ring, i + 1)) < 0;
	for (let i = 0; i < n; i++) {
		const [prev, point, next] = [at(ring, i - 1), at(ring, i), at(ring, i + 1)];
		const base = distance(prev, next);
		const depth = Math.abs(cross(prev, point, next)) / base;
		if (depth <= defaults.shellQuantumM || (reflex(i) && depth < defaults.shellNotchMinDepthM))
			return ring.filter((_, k) => k !== i);
	}
	for (let i = 0; i < n; i++) {
		if (distance(at(ring, i), at(ring, i + 1)) >= defaults.shellMinEdgeM) continue;
		const end = [i, i + 1].find(reflex);
		if (end !== undefined) return ring.filter((_, k) => k !== end % n);
		const [a, b, c, ...rest] = [...ring.slice(i), ...ring.slice(0, i)];
		const meet = lineMeet(rest.at(-1) ?? c, a, c, b);
		if (!meet) throw new RangeError('Shell outline has a short edge that cannot grow');
		return [meet, c, ...rest];
	}
	return undefined;
}

function growOutline(ring: readonly Vec2[]) {
	let current = [...ring];
	for (let step = growStep(current); step; step = growStep(current)) {
		if (step.length < minFacets) throw new RangeError('Shell outline collapsed');
		current = step;
	}
	return current;
}

/** Each per-core facet outline, joined into one plan. Wings leave re-entrant notches. */
export function readShellOutline(
	cores: readonly (readonly Vec2[])[],
	offsetM: number,
	facets: number
) {
	const outlines = cores.map((points) => readFacetOutline(points, offsetM, facets));
	return growOutline(outlines.length === 1 ? outlines[0] : unionOutlines(outlines));
}
