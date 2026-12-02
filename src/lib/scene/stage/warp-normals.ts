import type { BufferGeometry } from 'three/webgpu';

const components = /* Exact arithmetic: XYZ components per vertex. */ 3;
const corners = /* Exact arithmetic: a triangle has three corners. */ 3;

/** Recomputes smooth normals over the retained, packed buffers of an indexed stage fill. */
export function updateWarpNormals(geometry: BufferGeometry) {
	const index = geometry.getIndex();
	if (!index) {
		geometry.computeVertexNormals();
		return;
	}
	const normal = geometry.getAttribute('normal');
	const vertices = geometry.getAttribute('position').array;
	const indices = index.array;
	const normals = normal.array;
	normals.fill(/* Exact arithmetic: start with no accumulated face normals. */ 0);

	for (let i = 0; i < indices.length; i += corners) {
		const a = indices[i] * components;
		const b = indices[i + 1] * components;
		const c = indices[i + 2] * components;
		const cbX = vertices[c] - vertices[b];
		const cbY = vertices[c + 1] - vertices[b + 1];
		const cbZ = vertices[c + 2] - vertices[b + 2];
		const abX = vertices[a] - vertices[b];
		const abY = vertices[a + 1] - vertices[b + 1];
		const abZ = vertices[a + 2] - vertices[b + 2];
		// The unnormalized face normal weights each corner by the triangle's area.
		const x = cbY * abZ - cbZ * abY;
		const y = cbZ * abX - cbX * abZ;
		const z = cbX * abY - cbY * abX;
		for (let j = i; j < i + corners; j++) {
			const vertex = indices[j] * components;
			normals[vertex] += x;
			normals[vertex + 1] += y;
			normals[vertex + 2] += z;
		}
	}
	for (let i = 0; i < normals.length; i += components) {
		const x = normals[i];
		const y = normals[i + 1];
		const z = normals[i + 2];
		const length = Math.sqrt(x * x + y * y + z * z);
		if (!length) continue;
		const inverse = 1 / length;
		normals[i] = x * inverse;
		normals[i + 1] = y * inverse;
		normals[i + 2] = z * inverse;
	}
	normal.needsUpdate = true;
}
