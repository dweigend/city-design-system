import {
	Float32BufferAttribute,
	InstancedInterleavedBuffer,
	InterleavedBufferAttribute,
	Sphere,
	Vector3,
	type Object3D,
	type BufferGeometry,
	type Box3,
	type DataTexture,
	type Node
} from 'three/webgpu';
import { attribute, ivec2, mix, positionLocal, textureLoad, uniform, vec2, vec3 } from 'three/tsl';
import type { Edges } from './edges';

const xy = /* Exact arithmetic: two horizontal components. */ 2;
const xyz = /* Exact arithmetic: three spatial components. */ 3;
const coefficients = /* Exact arithmetic: three linear coefficients and one quadratic coefficient. */ 4;
const triangle = /* Exact arithmetic: three vertex indices per face. */ 3;
const zero = /* Exact arithmetic: zero displacement and absent components. */ 0;
const xAxis = /* Exact arithmetic: X is the first component. */ 0;
const yAxis = /* Exact arithmetic: Y is the second component. */ 1;
const lower = /* Exact arithmetic: negate the coordinates to find the minimum. */ -1;
const upper = /* Exact arithmetic: retain the coordinates to find the maximum. */ 1;
const nextTexel = /* Exact arithmetic: shift by one texel. */ 1;

export function readPartWarp(object: Object3D | null) {
	const amount: unknown = object?.userData.warpAmount;
	return typeof amount === 'number' ? amount : zero;
}

const warpAmount = uniform(zero).onObjectUpdate(({ object }) => readPartWarp(object));

export function warpedPosition() {
	return positionLocal.add(vec3(attribute('warpOffset', 'vec2').mul(warpAmount), zero));
}

function normalAt(base: string, delta: string) {
	const change = attribute(delta, 'vec4');
	const normal = attribute(base, 'vec3')
		.add(change.xyz.mul(warpAmount))
		.add(vec3(zero, zero, change.w.mul(warpAmount.mul(warpAmount))));
	const length = normal.length();
	const valid = length.greaterThan(zero);
	const one = /* Exact arithmetic: avoid division by zero for collapsed triangles. */ 1;
	return valid.select(normal.div(valid.select(length, one)), vec3(zero, zero, one));
}

function triangleNormals(positions: ArrayLike<number>, offsets: ArrayLike<number>) {
	const a = new Vector3();
	const b = new Vector3();
	const c = new Vector3();
	const abOffset = new Vector3();
	const acOffset = new Vector3();
	const base = new Vector3();
	const linear = new Vector3();
	const quadratic = new Vector3();
	const result = { base, linear, quadratic };

	return (i: number, j: number, k: number) => {
		a.fromArray(positions, i * xyz);
		b.fromArray(positions, j * xyz).sub(a);
		c.fromArray(positions, k * xyz).sub(a);
		abOffset.set(
			offsets[j * xy] - offsets[i * xy],
			offsets[j * xy + 1] - offsets[i * xy + 1],
			zero
		);
		acOffset.set(
			offsets[k * xy] - offsets[i * xy],
			offsets[k * xy + 1] - offsets[i * xy + 1],
			zero
		);
		// Expanding the cross product gives a quadratic whose last term lies on Z.
		base.crossVectors(b, c);
		linear.crossVectors(abOffset, c).add(quadratic.crossVectors(b, acOffset));
		quadratic.crossVectors(abOffset, acOffset);
		return result;
	};
}

export function fillWarpNormals(geometry: BufferGeometry, offsets: ArrayLike<number>) {
	const positions = geometry.getAttribute('position');
	const indices = geometry.getIndex();
	const count = indices?.count ?? positions.count;
	const bases = new Float32Array(positions.count * xyz);
	const deltas = new Float32Array(positions.count * coefficients);
	const normal = triangleNormals(positions.array, offsets);
	const vertexAt = (index: number) => indices?.getX(index) ?? index;
	for (let i = 0; i < count; i += triangle) {
		const a = vertexAt(i);
		const b = vertexAt(i + /* Exact arithmetic: second index of the triangle. */ 1);
		const c = vertexAt(i + /* Exact arithmetic: third index of the triangle. */ 2);
		const { base, linear, quadratic } = normal(a, b, c);
		for (const vertex of [a, b, c]) {
			const p = vertex * xyz;
			bases[p] += base.x;
			bases[p + 1] += base.y;
			bases[p + 2] += base.z;
			const d = vertex * coefficients;
			deltas[d] += linear.x;
			deltas[d + 1] += linear.y;
			deltas[d + 2] += linear.z;
			deltas[d + 3] += quadratic.z;
		}
	}
	geometry.setAttribute('warpNormalBase', new Float32BufferAttribute(bases, xyz));
	geometry.setAttribute('warpNormalDelta', new Float32BufferAttribute(deltas, coefficients));
	return normalAt('warpNormalBase', 'warpNormalDelta');
}

const endpointStride = xy + xy;
const normalStride = xyz + coefficients;
const quadraticOffset = normalStride - upper;

export function strokeWarpAttributes(
	geometry: BufferGeometry,
	edges: Edges,
	positions: ArrayLike<number>,
	offsetsByVertex: ArrayLike<number>,
	offsets: Float32Array,
	withNormals: boolean
) {
	const count = geometry.getAttribute('instanceStart').count;
	const stride = withNormals ? endpointStride + normalStride + normalStride : endpointStride;
	const packed = new Float32Array(count * stride);
	const buffer = new InstancedInterleavedBuffer(packed, stride);
	if (!withNormals) {
		packed.set(offsets);
	} else {
		for (let i = 0; i < count; i++) {
			const start = i * endpointStride;
			packed.set(offsets.subarray(start, start + endpointStride), i * stride);
		}
	}
	geometry.setAttribute('warpStartOffset', new InterleavedBufferAttribute(buffer, xy, zero));
	geometry.setAttribute('warpEndOffset', new InterleavedBufferAttribute(buffer, xy, xy));
	if (!withNormals) return;
	const normal = triangleNormals(positions, offsetsByVertex);
	const sides = [
		['warpFront', edges.fronts, edges.faces?.fronts, endpointStride],
		['warpBack', edges.backs, edges.faces?.backs, endpointStride + normalStride]
	] as const;
	for (const [name, bases, faces, start] of sides) {
		for (let i = 0; i < count; i++) {
			const destination = i * stride + start;
			const face = i * triangle;
			if (!faces) {
				packed.set(bases.slice(i * xyz, (i + 1) * xyz), destination);
				continue;
			}
			const { base, linear, quadratic } = normal(faces[face], faces[face + 1], faces[face + 2]);
			base.toArray(packed, destination);
			linear.toArray(packed, destination + xyz);
			packed[destination + quadraticOffset] = quadratic.z;
		}
		geometry.setAttribute(name + 'Base', new InterleavedBufferAttribute(buffer, xyz, start));
		geometry.setAttribute(
			name + 'Delta',
			new InterleavedBufferAttribute(buffer, coefficients, start + xyz)
		);
	}
}

export function warpedStrokeNormals() {
	return [
		normalAt('warpFrontBase', 'warpFrontDelta'),
		normalAt('warpBackBase', 'warpBackDelta')
	] as const;
}

export function warpedStrokeEndpoint(base: string, offset: string) {
	return attribute(base, 'vec3').add(vec3(attribute(offset, 'vec2').mul(warpAmount), zero));
}

type Extreme = { position: number; offset: number; from: number };

function maximumAt(
	positions: ArrayLike<number>,
	offsets: ArrayLike<number>,
	axis: number,
	sign: number
) {
	const intercepts = new Map<number, number>();
	for (let i = 0, j = 0; i < positions.length; i += xyz, j += xy) {
		const offset = sign * offsets[j + axis];
		const position = sign * positions[i + axis];
		if (position > (intercepts.get(offset) ?? -Infinity)) intercepts.set(offset, position);
	}
	const hull: Extreme[] = [];
	for (const [offset, position] of [...intercepts].sort(([a], [b]) => a - b)) {
		let from = -Infinity;
		while (hull.length) {
			const previous = hull[hull.length - 1];
			from = (previous.position - position) / (offset - previous.offset);
			if (from > previous.from) break;
			hull.pop();
		}
		hull.push({ offset, position, from });
	}
	return (amount: number) => {
		let low = 0;
		let high = hull.length;
		while (high - low > 1) {
			const middle = (low + high) >>> 1;
			if (amount < hull[middle].from) high = middle;
			else low = middle;
		}
		const { position, offset } = hull[low];
		return Math.fround(sign * (position + amount * offset)) + zero;
	};
}

/** Precomputes the XY extrema as piecewise-linear functions of the warp amount. */
export function warpBounds(
	geometry: BufferGeometry,
	positions: ArrayLike<number>,
	offsets: ArrayLike<number>
) {
	if (!positions.length) return undefined;
	geometry.computeBoundingBox();
	const box = geometry.boundingBox;
	if (!box) return undefined;
	const minX = maximumAt(positions, offsets, xAxis, lower);
	const minY = maximumAt(positions, offsets, yAxis, lower);
	const maxX = maximumAt(positions, offsets, xAxis, upper);
	const maxY = maximumAt(positions, offsets, yAxis, upper);
	const sphere = (geometry.boundingSphere ??= new Sphere());
	box.getBoundingSphere(sphere);
	return (amount: number) => {
		box.min.x = minX(amount);
		box.min.y = minY(amount);
		box.max.x = maxX(amount);
		box.max.y = maxY(amount);
		box.getBoundingSphere(sphere);
		return box;
	};
}

export function terrainVertexElevation(
	point: Node<'vec2'>,
	size: Node<'vec2'>,
	base: DataTexture,
	epoch: DataTexture | undefined,
	blend: Node<'float'>,
	scale: Node<'float'>
) {
	const lastIndex = size.sub(nextTexel);
	const vertexPoint = point.clamp(zero, lastIndex);
	const lower = vertexPoint.floor();
	const upper = lower.add(nextTexel).min(lastIndex);
	const fractionAtVertex = vertexPoint.fract();
	const vertexHeight = (image: DataTexture) => {
		// Explicit loads and weights keep the CPU raycast independent of sampler precision.
		const read = (x: typeof lower.x, y: typeof lower.y) =>
			textureLoad(image, ivec2(vec2(x, y)), zero).x;
		return mix(
			mix(read(lower.x, lower.y), read(upper.x, lower.y), fractionAtVertex.x),
			mix(read(lower.x, upper.y), read(upper.x, upper.y), fractionAtVertex.x),
			fractionAtVertex.y
		);
	};
	return (epoch ? mix(vertexHeight(base), vertexHeight(epoch), blend) : vertexHeight(base)).mul(
		scale
	);
}

/** One CPU vertex sampler for the live mesh and the retained frame's picking proxy. */
export function terrainVertexSampler(
	geometry: BufferGeometry,
	amount: number,
	elevation?: (x: number, y: number) => number
) {
	const positions = geometry.getAttribute('position');
	const offsets = amount ? geometry.getAttribute('warpOffset') : undefined;
	return (index: number, point: Vector3) => {
		point.fromBufferAttribute(positions, index);
		if (elevation) point.z = elevation(point.x, point.y);
		if (offsets) {
			point.x = Math.fround(point.x + offsets.getX(index) * amount);
			point.y = Math.fround(point.y + offsets.getY(index) * amount);
		}
		return point;
	};
}

function readTerrainIndex(
	indices: ReturnType<BufferGeometry['getIndex']>,
	slot: number,
	count: number
) {
	const index = indices ? indices.getX(slot) : slot;
	if (!Number.isInteger(index) || index < zero || index >= count)
		throw new RangeError('Terrain mesh index is out of range');
	return index;
}

/** Samples the rendered vertices for the displaced Z bounds and ground cast. */
export function sampleTerrainCast(
	geometry: BufferGeometry,
	box: Box3,
	readVertex: ReturnType<typeof terrainVertexSampler>
) {
	const vertex = new Vector3();
	const { count, itemSize } = geometry.getAttribute('position');
	const indices = geometry.getIndex();
	const visited = indices && new Uint8Array(count);
	const positions = new Float32Array(count * itemSize);
	let offset = zero;
	box.min.z = Infinity;
	box.max.z = -Infinity;
	for (let i = zero; i < (indices?.count ?? count); i++) {
		const index = readTerrainIndex(indices, i, count);
		if (visited?.[index]) continue;
		if (visited) visited[index] = /* Exact arithmetic: mark the vertex as visited. */ 1;
		readVertex(index, vertex).toArray(positions, offset);
		offset += itemSize;
		box.min.z = Math.min(box.min.z, vertex.z);
		box.max.z = Math.max(box.max.z, vertex.z);
	}
	return positions.subarray(zero, offset);
}
