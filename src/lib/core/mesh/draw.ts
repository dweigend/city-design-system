import { resolveExtrusionProfile, type Shape } from '../object';

const xyz = /* Exact arithmetic: components per point or normal. */ 3;
const xy = /* Exact arithmetic: components per planar point. */ 2;
const triangle = /* Exact arithmetic: indices per triangle. */ 3;

/** Indexed geometry in authoritative meter coordinates and original triangle order. */
export type ShapeArrays = Pick<Extract<Shape, { kind: 'mesh' }>, 'positions' | 'indices'>;

/** Triangulates a counterclockwise XY contour, returning cap indices in drawing order. */
export type CapTriangulator = (contour: Float64Array) => number[];

function prismCaps(shape: Exclude<Shape, { kind: 'mesh' }>, triangulate: CapTriangulator) {
	const { ring, base, top } = resolveExtrusionProfile(shape);
	let area = 0;
	for (let i = 0, last = ring.length - 1; i < ring.length; last = i++) {
		area += ring[last][0] * ring[i][1] - ring[i][0] * ring[last][1];
	}
	const signedArea = area * /* Exact arithmetic: the shoelace sum is twice the signed area. */ 0.5;
	const points = signedArea < 0 ? [...ring].reverse() : ring;
	const first = points[0];
	const last = points.at(-1);
	const count =
		points.length > xy && first[0] === last?.[0] && first[1] === last[1]
			? points.length - 1
			: points.length;
	const flat = new Float64Array(count * xy);
	for (let i = 0; i < count; i++) flat.set(points[i], i * xy);
	const sides = count === xy ? 1 : count;
	return { flat, base, top, count, sides, caps: triangulate(flat) };
}

/** Counts triangles in the same cap triangulation and side winding used for drawing. */
export function readShapeTriangleCount(shape: Shape, triangulate: CapTriangulator): number {
	if (shape.kind === 'mesh') return shape.indices.length / triangle;
	const { base, top, sides, caps } = prismCaps(shape, triangulate);
	const count = caps.length / triangle;
	return base === top ? count : xy * (count + sides);
}

/** Assembles meter-space extrusion profiles using the supplied cap triangulator.
 * Indexed sources are borrowed as-is. */
export function readShapeArrays(shape: Shape, triangulate: CapTriangulator): ShapeArrays {
	if (shape.kind === 'mesh') return { positions: shape.positions, indices: shape.indices };
	const { flat, base, top, count, sides, caps } = prismCaps(shape, triangulate);
	const positions: number[] = [];
	for (const z of base === top ? [top] : [base, top])
		for (let i = 0; i < flat.length; i += xy) positions.push(flat[i], flat[i + 1], z);
	if (base === top) return { positions, indices: caps };
	const indices: number[] = [];
	for (let i = 0; i < caps.length; i += triangle) {
		const a = caps[i],
			b = caps[i + 1],
			c = caps[i + xy];
		indices.push(c, b, a, a + count, b + count, c + count);
	}
	for (let a = 0; a < sides; a++) {
		const b = (a + 1) % count;
		indices.push(a, b, b + count, a, b + count, a + count);
	}
	return { positions, indices };
}

/** Detached projection buffers. Float32 positions round once for drawing, while source
 * geometry stays in meters at full precision. Indices address the packed vertices. */
export type DrawMesh = { positions: Float32Array; normals: Float32Array; indices: Uint32Array };

/** Packs drawing vertices and area-weighted normals, optionally splitting every flat face.
 * The cross-product order and float32 accumulation match the stage's indexed normal pass. */
export function createDrawMesh(
	source: Readonly<{ positions: ArrayLike<number>; indices: ArrayLike<number> }>,
	smooth: boolean
): DrawMesh {
	const indices = new Uint32Array(source.indices.length);
	const positions = smooth
		? new Float32Array(source.positions)
		: new Float32Array(indices.length * xyz);
	for (let i = 0; i < indices.length; i++) {
		const index = source.indices[i];
		indices[i] = smooth ? index : i;
		if (!smooth) {
			const from = index * xyz;
			const to = i * xyz;
			positions[to] = source.positions[from];
			positions[to + 1] = source.positions[from + 1];
			positions[to + xy] = source.positions[from + xy];
		}
	}
	return { positions, normals: drawNormals(positions, indices), indices };
}

function drawNormals(positions: Float32Array, indices: Uint32Array) {
	const normals = new Float32Array(positions.length);
	for (let i = 0; i < indices.length; i += triangle) {
		const a = indices[i] * xyz,
			b = indices[i + 1] * xyz,
			c = indices[i + xy] * xyz;
		if (a === b || b === c || a === c) continue;
		const cx = positions[c] - positions[b];
		const cy = positions[c + 1] - positions[b + 1];
		const cz = positions[c + xy] - positions[b + xy];
		const ax = positions[a] - positions[b];
		const ay = positions[a + 1] - positions[b + 1];
		const az = positions[a + xy] - positions[b + xy];
		const x = cy * az - cz * ay;
		const y = cz * ax - cx * az;
		const z = cx * ay - cy * ax;
		for (let corner = 0; corner < triangle; corner++) {
			const at = indices[i + corner] * xyz;
			normals[at] += x;
			normals[at + 1] += y;
			normals[at + xy] += z;
		}
	}
	for (let i = 0; i < normals.length; i += xyz) {
		const x = normals[i],
			y = normals[i + 1],
			z = normals[i + xy];
		const inverse = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
		normals[i] = x * inverse;
		normals[i + 1] = y * inverse;
		normals[i + xy] = z * inverse;
	}
	return normals;
}
