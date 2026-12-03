import { SkeletonBuilder } from 'straight-skeleton';
import {
	abs,
	area2,
	canonical,
	cross,
	delta,
	dot,
	edges,
	joinRings,
	key,
	norm2,
	onSide,
	simpleRing,
	split,
	type Point,
	type Ring
} from './subdivision-frame';
import {
	edgeLabel,
	stitch,
	type Frame,
	type Label,
	type Region,
	type Ridge
} from './subdivision-oracle';
import type { ParcelDimensions } from './subdivision-types';

function isBisector(before: Point, after: Point, direction: Point) {
	const from = cross(before, direction);
	const to = cross(after, direction);
	if (from > 0n || to < 0n) return false;
	// Compare the squared difference of the distances to the two lane support lines.
	// The ridge endpoint can have moved by two lattice units during quantization.
	const a = from ** 2n * norm2(after);
	const b = to ** 2n * norm2(before);
	const margin = 4n * norm2(before) * norm2(after);
	return abs(a - b) <= margin || (a + b - margin) ** 2n <= 4n * a * b;
}

type Face = Readonly<{ ring: Ring; a: Point; b: Point; lane: boolean }>;

function readWavefront(ring: Ring, frame: Frame) {
	const outline = ring.filter((p, i) => {
		const before = ring[(i + ring.length - 1) % ring.length];
		const after = ring[(i + 1) % ring.length];
		return cross(delta(p, before), delta(after, p)) !== 0n;
	});
	// Convert local lattice positions once. The kernel supplies candidate topology.
	// All cuts, incidence and acceptance are checked on our own lattice.
	const quantum = frame.length([1n, 0n]);
	const at = (p: { X: number; Y: number }): Point =>
		frame.snap([frame.origin[0] + p.X, frame.origin[1] + p.Y]);
	try {
		const skeleton = SkeletonBuilder.BuildFromGeoJSON([
			[outline.map(([x, y]) => [Number(x) * quantum, Number(y) * quantum])]
		]);
		if (skeleton.Edges.length !== outline.length) return;
		const faces = new Map<string, { ring: Ring; a: Point; b: Point }>();
		for (const { Edge, Polygon } of skeleton.Edges) {
			const a = at(Edge.Begin);
			const b = at(Edge.End);
			const path = canonical(
				Polygon.map(at).filter(
					(p, i, all) => key(p) !== key(all[(i + all.length - 1) % all.length])
				)
			);
			if (!simpleRing(path)) return;
			faces.set(key(a), { ring: path, a, b });
		}
		return edges(outline).map(([a, b]) => {
			const face = faces.get(key(a));
			return face && key(face.b) === key(b) ? face : undefined;
		});
	} catch {
		// Incomplete wavefronts are rejected as candidates.
		return;
	}
}

export function readSkeleton(ring: Ring, labels: readonly Label[], frame: Frame) {
	const wave = readWavefront(ring, frame);
	if (!wave) return;
	const faces: Face[] = [];
	for (const face of wave) {
		if (!face) return;
		const lane = labels.some(
			({ source, a, b }) =>
				source.kind === 'lane' && onSide(a, face.a, face.b, 2n) && onSide(b, face.a, face.b, 2n)
		);
		faces.push({ ...face, lane });
	}
	const bisectors: Ridge[] = [];
	for (const [i, { a: corner, b: next, ring: face }] of faces.entries()) {
		const previous = faces[(i + faces.length - 1) % faces.length];
		const followingLane = edgeLabel(corner, next, labels, 2n)?.source;
		const previousLane = edgeLabel(previous.a, corner, labels, 2n)?.source;
		if (
			previousLane?.kind !== 'lane' ||
			followingLane?.kind !== 'lane' ||
			previousLane.logicalLaneId === followingLane.logicalLaneId
		)
			continue;
		const u = delta(previous.a, corner);
		const v = delta(next, corner);
		const d = dot(u, v);
		if (cross(u, v) < 0n && d > 0n && 4n * d ** 2n > norm2(u) * norm2(v)) continue;
		const ridge = edges(face).find(
			([a, b]) => key(b) === key(corner) && !onSide(a, previous.a, corner, 2n)
		);
		if (
			ridge &&
			isBisector(u, v, delta(ridge[0], corner)) &&
			edges(previous.ring).some(([a, b]) => key(a) === key(ridge[1]) && key(b) === key(ridge[0]))
		)
			bisectors.push([ridge[1], ridge[0]]);
	}
	return { faces, bisectors };
}

export function sliceSkeleton(
	faces: readonly Face[],
	tier: ParcelDimensions,
	frame: Frame,
	offset: number
): Region[] | undefined {
	const regions: Region[] = [];
	for (const [i, { ring, a, b, lane }] of faces.entries()) {
		const axis = delta(b, a);
		const length = frame.length(axis);
		const least = Math.max(1, Math.ceil(length / tier.widthM[1]));
		const most = Math.max(1, Math.floor(length / tier.widthM[0]));
		// Start at the widest admissible divisions so a corner retains room to wrap.
		const count = lane ? Math.min(most, least + offset) : 1;
		let rest = ring;
		const lo = dot(a, axis);
		const hi = dot(b, axis);
		for (let j = 0; j < count; j++) {
			let part = rest;
			if (j + 1 < count) {
				const divisor = BigInt(count);
				const station = (divisor - BigInt(j + 1)) * lo + BigInt(j + 1) * hi;
				[part, rest] = split(rest, axis, station, divisor);
			}
			if (!simpleRing(part)) return;
			regions.push({ ring: part, path: ['face', i, j] });
		}
	}
	return regions;
}

export function repairNeighbors(
	regions: readonly Region[],
	index: number,
	maxArea: number,
	frame: Frame
) {
	const first = regions[index];
	const commonBoundary = (second: Ring) =>
		edges(first.ring).some(([a, b]) =>
			edges(second).some(([c, d]) => {
				const side = delta(b, a);
				if (dot(side, delta(d, c)) >= 0n) return false;
				const points = [a, b, c, d].filter((p) => onSide(p, a, b, 2n) && onSide(p, c, d, 2n));
				return new Set(points.map(key)).size > 1;
			})
		);
	const repairs: { index: number; ring: Ring }[] = [];
	for (const [peer, { ring }] of regions.entries()) {
		if (
			peer === index ||
			frame.area(ring) + frame.area(first.ring) > maxArea ||
			!commonBoundary(ring)
		)
			continue;
		const joined = joinRings(first.ring, ring);
		if (!joined || area2(joined) !== area2(first.ring) + area2(ring)) continue;
		repairs.push({ index: peer, ring: joined });
	}
	return repairs;
}

export function stitchSkeleton(regions: readonly Region[], boundary: Ring) {
	const vertices = [
		...new Map(
			[...boundary, ...regions.flatMap(({ ring }) => ring)].map((p) => [key(p), p])
		).values()
	];
	return regions.map(({ ring, path }) => ({ path, ring: stitch(ring, vertices, 2n) }));
}
