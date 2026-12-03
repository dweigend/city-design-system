import {
	Float32BufferAttribute,
	InstancedBufferAttribute,
	Sphere,
	Vector3,
	type BufferGeometry
} from 'three/webgpu';
import { attribute, positionLocal, uniform, vec3 } from 'three/tsl';
import { lineEndpointContext } from './edges';

const xy = /* Exact arithmetic: two horizontal components. */ 2;
const xyz = /* Exact arithmetic: three spatial components. */ 3;
const coefficients = /* Exact arithmetic: three linear coefficients and one quadratic coefficient. */ 4;
const triangle = /* Exact arithmetic: three vertex indices per face. */ 3;
const zero = /* Exact arithmetic: zero displacement and absent components. */ 0;
const xAxis = /* Exact arithmetic: X is the first component. */ 0;
const yAxis = /* Exact arithmetic: Y is the second component. */ 1;
const lower = /* Exact arithmetic: negate the coordinates to find the minimum. */ -1;
const upper = /* Exact arithmetic: retain the coordinates to find the maximum. */ 1;

export function warpUniform() {
	return uniform(zero);
}

type WarpUniform = ReturnType<typeof warpUniform>;

export function warpedPosition(amount: WarpUniform) {
	return positionLocal.add(vec3(attribute('warpOffset', 'vec2').mul(amount), zero));
}

function normalAt(base: string, delta: string, amount: WarpUniform) {
	const change = attribute(delta, 'vec4');
	return attribute(base, 'vec3')
		.add(change.xyz.mul(amount))
		.add(vec3(zero, zero, change.w.mul(amount.mul(amount))))
		.normalize();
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

export function fillWarpNormals(
	geometry: BufferGeometry,
	offsets: ArrayLike<number>,
	amount: WarpUniform
) {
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
	return normalAt('warpNormalBase', 'warpNormalDelta', amount);
}

export function strokeWarpNormals(
	geometry: BufferGeometry,
	name: string,
	faces: readonly number[],
	positions: ArrayLike<number>,
	offsets: ArrayLike<number>,
	amount: WarpUniform
) {
	const count = faces.length / triangle;
	const bases = new Float32Array(count * xyz);
	const deltas = new Float32Array(count * coefficients);
	const normal = triangleNormals(positions, offsets);
	for (let i = 0; i < count; i++) {
		const face = i * triangle;
		const { base, linear, quadratic } = normal(faces[face], faces[face + 1], faces[face + 2]);
		base.toArray(bases, i * xyz);
		linear.toArray(deltas, i * coefficients);
		deltas[i * coefficients + 3] = quadratic.z;
	}
	geometry.setAttribute(name + 'Base', new InstancedBufferAttribute(bases, xyz));
	geometry.setAttribute(name + 'Delta', new InstancedBufferAttribute(deltas, coefficients));
	return normalAt(name + 'Base', name + 'Delta', amount);
}

export function strokeWarp(geometry: BufferGeometry, offsets: Float32Array, amount: WarpUniform) {
	const endpoints = [
		['baseStart', 'warpStartOffset'],
		['baseEnd', 'warpEndOffset']
	] as const;
	const [start, end] = endpoints.map(([base, offset], endpoint) => {
		const attributeBase = geometry.getAttribute(base);
		const values = new Float32Array(attributeBase.count * xy);
		for (let i = 0; i < values.length; i += xy) {
			const source = i * xy + endpoint * xy;
			values[i] = offsets[source];
			values[i + 1] = offsets[source + 1];
		}
		geometry.setAttribute(offset, new InstancedBufferAttribute(values, xy));
		return attribute(base, 'vec3').add(vec3(attribute(offset, 'vec2').mul(amount), zero));
	});
	return lineEndpointContext(start, end);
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
