import {
	PlaceableObject,
	hasMeshBuffers,
	readMeshBuffers,
	readPackedMesh,
	type Shape
} from '$lib/core/object';
import type { TerrainField } from '$lib/scene/surface';
import { defaults } from '../../config/inspector';
import * as read from './readers';
const { coordinate: number, object, point2, point3, oneOf } = read;
type Mesh = Extract<Shape, { kind: 'mesh' }>;
type WirePositions = Float64Array<ArrayBuffer>;
type WireIndices = Uint32Array<ArrayBuffer>;
type WireMesh = { kind: 'mesh'; positions: WirePositions; indices: WireIndices };
export type WireShape = Exclude<Shape, Mesh> | WireMesh;
/** Tracks shapes by identity using the core contract's validated owner check. */
export function createMeshRegistry() {
	const meshes = new WeakSet<Mesh>();
	return {
		add(owner: PlaceableObject) {
			if (!PlaceableObject.isValidated(owner)) throw new TypeError('Expected a validated object');
			for (const { shape } of owner.parts) if (shape.kind === 'mesh') meshes.add(shape);
			return owner;
		},
		has: (shape: Mesh) => meshes.has(shape)
	};
}

export type MeshRegistry = ReturnType<typeof createMeshRegistry>;
const readBox = object({
	kind: oneOf('box'),
	center: point3,
	size: point3,
	rotation: number
});
const readPrism = object({
	kind: oneOf('prism'),
	polygon: read.list(defaults.codeMaxPrismPoints, point2),
	base: number,
	top: number
});
function readMesh(value: unknown, path: string, budget: Budget, registry?: MeshRegistry) {
	const fields = read.descriptors(value, path);
	for (const key of Reflect.ownKeys(fields))
		if (key !== 'kind' && key !== 'positions' && key !== 'indices')
			read.invalid(`${path}.${String(key)}`, 'unknown key');
	let shape = value as Mesh;
	// Trusted buffers bypass the public lazy-accessor views.
	const trusted = registry?.has(shape) || hasMeshBuffers(shape) || readPackedMesh(shape);
	if (!trusted) {
		const readVector = (key: 'positions' | 'indices', limit: number) => {
			const at = `${path}.${key}`;
			return read.readArray(read.property(fields[key], at), at, limit * 3, number);
		};
		const positions = readVector('positions', budget.vertices);
		const indices = readVector('indices', budget.triangles);
		shape = { kind: 'mesh', positions, indices };
	}
	const { positions, indices } = readMeshBuffers(shape);
	const vertices = positions.length / 3;
	const triangles = indices.length / 3;
	if (!Number.isInteger(vertices) || !Number.isInteger(triangles))
		read.invalid(path, 'expected XYZ positions and index triples');
	takeGeometry(budget, vertices, triangles, path);
	for (const value of positions) number(value, `${path}.positions`);
	const indexPath = `${path}.indices`;
	const invalidIndex = 'expected three distinct in-range vertex indices per triangle';
	const isVertex = (value: number) => Number.isInteger(value) && value >= 0 && value < vertices;
	for (let index = 0; index < indices.length; index += 3) {
		const a = indices[index],
			b = indices[index + 1],
			c = indices[index + 2];
		if (a === b || b === c || a === c || !isVertex(a) || !isVertex(b) || !isVertex(c))
			read.invalid(indexPath, invalidIndex);
	}
	return { kind: 'mesh', positions, indices: Uint32Array.from(indices) } satisfies WireMesh;
}
export type Budget = { vertices: number; triangles: number; terrainTexels: number };
function takeGeometry(budget: Budget, vertices: number, triangles: number, path: string) {
	budget.vertices -= vertices;
	budget.triangles -= triangles;
	if (budget.vertices < 0 || budget.triangles < 0)
		read.invalid(path, 'frame exceeds the vertex or triangle limit');
}

export function readShape(value: unknown, path: string, budget: Budget, registry?: MeshRegistry) {
	const kind = read.readTag(value, path);
	if (kind === 'mesh') return readMesh(value, path, budget, registry);
	if (kind === 'box') {
		const box = readBox(value, path);
		const [cx, cy, cz] = box.center;
		const [x, y, z] = box.size;
		if (box.size.some((size) => size < 0)) read.invalid(path, 'expected nonnegative box extents');
		const radius = Math.hypot(x, y) / 2;
		number(Math.abs(cx) + radius, path);
		number(Math.abs(cy) + radius, path);
		number(Math.abs(cz) + z / 2, path);
		takeGeometry(budget, 8, 12, path);
		return box;
	}
	if (kind !== 'prism') read.invalid(path, 'expected a box, prism or mesh');
	const prism = readPrism(value, path);
	const points = prism.polygon.length;
	if (points < 3 || prism.top < prism.base)
		read.invalid(path, 'expected a prism ring and ordered heights');
	takeGeometry(budget, points * 2, points * 4 - 4, path);
	return prism;
}

const textureAxis = read.checked(
	number,
	(axis) => Number.isInteger(axis) && axis >= 1 && axis <= defaults.codeMaxTextureAxis,
	`terrain texture axis must be 1–${defaults.codeMaxTextureAxis} texels`
);
function terrainSamples(value: unknown, path: string, count: number) {
	if (!ArrayBuffer.isView(value) || Object.getPrototypeOf(value) !== Float32Array.prototype)
		read.invalid(path, 'expected a Float32Array');
	// Read native buffer metadata without observing properties shadowed by the caller.
	const prototype = Object.getPrototypeOf(Float32Array.prototype) as object;
	const metadata = Object.getOwnPropertyDescriptors(prototype);
	const buffer: unknown = metadata.buffer.get?.call(value);
	const offset: unknown = metadata.byteOffset.get?.call(value);
	if (
		!(buffer instanceof ArrayBuffer) ||
		typeof offset !== 'number' ||
		metadata.length.get?.call(value) !== count
	)
		read.invalid(path, 'expected four samples per texel over an ArrayBuffer');
	const samples = new Float32Array(new Float32Array(buffer, offset, count));
	for (const sample of samples) number(sample, path);
	return samples;
}
const readTerrainFields = object({
	...read.fields(textureAxis, 'columns', 'rows'),
	...read.fields(number, 'width', 'depth'),
	samples: (value: unknown) => value
});

export function readTerrain(value: unknown, path: string, budget: Budget): TerrainField {
	const terrain = readTerrainFields(value, path);
	const texels = terrain.columns * terrain.rows;
	budget.terrainTexels -= texels;
	if (budget.terrainTexels < 0) read.invalid(path, 'frame exceeds the terrain texture limit');
	if (terrain.width <= 0 || terrain.depth <= 0)
		read.invalid(path, 'expected positive terrain dimensions');
	return { ...terrain, samples: terrainSamples(terrain.samples, `${path}.samples`, texels * 4) };
}
