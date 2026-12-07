const xyz = /* Exact arithmetic: components per point or normal. */ 3;
const segment = /* Exact arithmetic: two XYZ points per segment. */ 6;
const zAxis = /* Exact arithmetic: Z component of a point. */ 2;
const doubling = /* Exact arithmetic: transform buffer capacity grows geometrically. */ 2;
const first = /* Exact arithmetic: empty size or first vertex index. */ 0;

export type Provenance = { fronts: number[]; backs: number[] };

/** Detached drawing segments and incident face normals in source order. Optional provenance
 * records source vertex indices for independently displaced endpoints and faces. */
export type DrawEdges = {
	segments: Float32Array;
	fronts: Float32Array;
	backs: Float32Array;
	vertices?: number[];
	faces?: Provenance;
};

export type Weld = { perMeter: number; vertices?: number[] };

function writePoint(output: Float32Array, to: number, source: ArrayLike<number>, vertex: number) {
	const from = vertex * xyz;
	output[to] = source[from];
	output[to + 1] = source[from + 1];
	output[to + zAxis] = source[from + zAxis];
}

export function createEdgeWriter(
	positions: ArrayLike<number>,
	{ vertices }: Weld,
	faces?: Provenance
) {
	let segments = new Float32Array(first);
	let fronts = new Float32Array(first);
	let backs = new Float32Array(first);
	let count = 0;
	return {
		write(a: number, b: number, normals: ArrayLike<number>, front: number, back: number) {
			if (count * segment === segments.length) {
				const size = Math.max(1, count * doubling);
				const nextSegments = new Float32Array(size * segment);
				const nextFronts = new Float32Array(size * xyz);
				const nextBacks = new Float32Array(size * xyz);
				nextSegments.set(segments);
				nextFronts.set(fronts);
				nextBacks.set(backs);
				segments = nextSegments;
				fronts = nextFronts;
				backs = nextBacks;
			}
			writePoint(segments, count * segment, positions, a);
			writePoint(segments, count * segment + xyz, positions, b);
			writePoint(fronts, count * xyz, normals, front);
			writePoint(backs, count * xyz, normals, back);
			vertices?.push(a, b);
			count++;
		},
		finish(): DrawEdges {
			return {
				segments: segments.subarray(first, count * segment),
				fronts: fronts.subarray(first, count * xyz),
				backs: backs.subarray(first, count * xyz),
				vertices,
				faces
			};
		}
	};
}

export type EdgeWriter = ReturnType<typeof createEdgeWriter>;
