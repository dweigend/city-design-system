import {
	createEdgeWriter,
	type DrawEdges,
	type EdgeWriter,
	type Provenance,
	type Weld
} from './draw-edge-output';
import { weldVertices } from './weld';

const xyz = /* Exact arithmetic: components per point or normal. */ 3;
const triangle = /* Exact arithmetic: indices per triangle. */ 3;
const zAxis = /* Exact arithmetic: Z component of a point. */ 2;
const first = /* Exact arithmetic: empty size or first vertex index. */ 0;
const noFace = /* Exact arithmetic: negative index indicates no adjacent face. */ -1;

function edgeKey(a: number, b: number, count: number) {
	return Math.min(a, b) * count + Math.max(a, b);
}

function nextSide(side: number) {
	return side - (side % triangle) + ((side + 1) % triangle);
}

function faceNormal(
	normals: Float64Array,
	i: number,
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	from: number
) {
	const a = indices[from] * xyz;
	const b = indices[from + 1] * xyz;
	const c = indices[from + zAxis] * xyz;
	const bx = positions[b] - positions[a];
	const by = positions[b + 1] - positions[a + 1];
	const bz = positions[b + zAxis] - positions[a + zAxis];
	const cx = positions[c] - positions[a];
	const cy = positions[c + 1] - positions[a + 1];
	const cz = positions[c + zAxis] - positions[a + zAxis];
	const x = by * cz - bz * cy;
	const y = bz * cx - bx * cz;
	const z = bx * cy - by * cx;
	const inverse = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
	normals[i] = x * inverse;
	normals[i + 1] = y * inverse;
	normals[i + zAxis] = z * inverse;
	const nx = normals[i];
	const ny = normals[i + 1];
	const nz = normals[i + zAxis];
	return nx * nx + ny * ny + nz * nz;
}

function creaseGroup(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	welded: Uint32Array,
	begin: number,
	end: number,
	dot: number,
	writer: EdgeWriter,
	faces?: Provenance
) {
	const length = end - begin;
	const normals = new Float64Array(length);
	const fronts = new Uint32Array(length);
	const backs = new Int32Array(length).fill(noFace);
	const edges = new Map<number, number>();
	for (let i = begin; i < end; i += triangle) {
		if (!faceNormal(normals, i - begin, positions, indices, i)) continue;
		for (let side = i; side < i + triangle; side++) {
			const key = edgeKey(welded[indices[side]], welded[indices[nextSide(side)]], welded.length);
			const edge = edges.get(key);
			if (edge === undefined) {
				fronts[edges.size] = side;
				edges.set(key, edges.size);
			} else if (backs[edge] === noFace) backs[edge] = i;
		}
	}
	writeCreases({ indices, begin, dot, writer, faces }, normals, fronts, backs, edges.size);
}

type CreaseOutput = {
	indices: ArrayLike<number>;
	begin: number;
	dot: number;
	writer: EdgeWriter;
	faces?: Provenance;
};

function writeCreases(
	{ indices, begin, dot, writer, faces }: CreaseOutput,
	normals: Float64Array,
	fronts: Uint32Array,
	backs: Int32Array,
	size: number
) {
	for (let edge = 0; edge < size; edge++) {
		const side = fronts[edge];
		const start = side - (side % triangle);
		const other = backs[edge];
		const a = start - begin;
		const b = other === noFace ? a : other - begin;
		if (
			other !== noFace &&
			normals[a] * normals[b] +
				normals[a + 1] * normals[b + 1] +
				normals[a + zAxis] * normals[b + zAxis] >
				dot
		)
			continue;
		writer.write(indices[side], indices[nextSide(side)], normals, a / xyz, b / xyz);
		if (faces) {
			const back = other === noFace ? start : other;
			faces.fronts.push(indices[start], indices[start + 1], indices[start + zAxis]);
			faces.backs.push(indices[back], indices[back + 1], indices[back + zAxis]);
		}
	}
}

/** Reads crease group ends on triangle boundaries, defaulting to the full index array. */
export function readCreaseGroups(indexCount: number, groups?: readonly number[]) {
	let begin = first;
	for (const [index, end] of (groups ?? []).entries()) {
		if (!Number.isInteger(end) || end < begin || end > indexCount || end % triangle !== first)
			throw new RangeError(
				`creaseGroups[${index}] must be a triangle boundary between ${begin} and ${indexCount}`
			);
		begin = end;
	}
	return groups ?? [indexCount];
}

/** Extracts ordered crease edges independently per group. Welding rounds input coordinates
 * with Math.round at the supplied resolution. Edge decisions use Float64; only output rounds. */
export function readCreaseEdges(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	options: Weld & { dot: number; groups?: readonly number[]; faces?: Provenance }
): DrawEdges {
	const { groups, faces, dot, perMeter } = options;
	const groupEnds = readCreaseGroups(indices.length, groups);
	const writer = createEdgeWriter(positions, options, faces);
	if (indices.length) {
		const welded = weldVertices(positions, perMeter);
		let begin = 0;
		for (const end of groupEnds) {
			creaseGroup(positions, indices, welded, begin, end, dot, writer, faces);
			begin = end;
		}
	}
	return writer.finish();
}

/** Extracts open boundaries by parity. Per-cell mode welds after finding each cell's rim. */
export function readBoundaryEdges(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	options: Weld & { perCell: boolean }
): DrawEdges {
	const writer = createEdgeWriter(positions, options);
	if (!indices.length) return writer.finish();
	const welded = weldVertices(positions, options.perMeter);
	const count = welded.length;
	const edges = new Set<number>();
	for (let side = 0; side < indices.length; side++) {
		const a = indices[side];
		const b = indices[nextSide(side)];
		const from = options.perCell ? a : welded[a];
		const to = options.perCell ? b : welded[b];
		if (from === to) continue;
		const key = edgeKey(from, to, count);
		if (!edges.delete(key)) edges.add(key);
	}
	const drawn = new Set<number>();
	const up = /* Exact arithmetic: a boundary has an upward unit normal. */ [0, 0, 1];
	for (const key of edges) {
		const a = welded[Math.floor(key / count)];
		const b = welded[key % count];
		const segmentKey = edgeKey(a, b, count);
		if (a === b || drawn.has(segmentKey)) continue;
		drawn.add(segmentKey);
		writer.write(a, b, up, first, first);
	}
	return writer.finish();
}
