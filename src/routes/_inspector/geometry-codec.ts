import {
	PlaceableObject,
	hasMeshBuffers,
	readMeshBuffers,
	readPackedMesh,
	type Shape
} from '$lib/core/object';
import type { TerrainField } from '$lib/scene/surface';
import { defaults } from '../../config/inspector';
import { descriptors, invalid, property } from './input';
import {
	coordinate,
	object,
	oneOf,
	point2,
	point3,
	readArray,
	readFields,
	readTag,
	required
} from './readers';

type Mesh = Extract<Shape, { kind: 'mesh' }>;
type WireMesh = {
	kind: 'mesh';
	positions: Float64Array<ArrayBuffer>;
	indices: Uint32Array<ArrayBuffer>;
};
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

const readBox = object(
	{ kind: oneOf({ box: true }), center: point3, size: point3, rotation: coordinate },
	['kind', 'center', 'size', 'rotation']
);
const readPrism = object(
	{
		kind: oneOf({ prism: true }),
		polygon: (value, path) => readArray(value, path, defaults.codeMaxPrismPoints, point2),
		base: coordinate,
		top: coordinate
	},
	['kind', 'polygon', 'base', 'top']
);

function readMesh(
	value: unknown,
	path: string,
	registry: MeshRegistry | undefined,
	budget: Budget
) {
	const fields = descriptors(value, path);
	for (const key of Reflect.ownKeys(fields)) {
		if (key !== 'kind' && key !== 'positions' && key !== 'indices')
			invalid(`${path}.${String(key)}`, 'unknown key');
	}
	const trusted =
		registry?.has(value as Mesh) ||
		hasMeshBuffers(value as Mesh) ||
		readPackedMesh(value as Mesh) !== undefined;
	let shape: Mesh;
	if (trusted) {
		// The core WeakMaps supply the buffers without reading the public lazy-accessor views.
		shape = value as Mesh;
	} else {
		shape = {
			kind: 'mesh',
			positions: readArray(
				property(fields.positions, `${path}.positions`),
				`${path}.positions`,
				budget.vertices * 3,
				coordinate
			),
			indices: readArray(
				property(fields.indices, `${path}.indices`),
				`${path}.indices`,
				budget.triangles * 3,
				coordinate
			)
		};
	}
	const { positions, indices } = readMeshBuffers(shape);
	const vertices = positions.length / 3;
	const triangles = indices.length / 3;
	if (!Number.isInteger(vertices) || !Number.isInteger(triangles))
		invalid(path, 'expected XYZ positions and index triples');
	takeGeometry(budget, vertices, triangles, path);
	const positionPath = `${path}.positions`;
	for (const value of positions) coordinate(value, positionPath);
	validateTriangles(indices, vertices, `${path}.indices`);
	return { kind: 'mesh', positions, indices: Uint32Array.from(indices) } satisfies WireMesh;
}

function validateTriangles(indices: Float64Array, vertices: number, path: string) {
	const isVertex = (value: number) => Number.isInteger(value) && value >= 0 && value < vertices;
	for (let index = 0; index < indices.length; index += 3) {
		const a = indices[index];
		const b = indices[index + 1];
		const c = indices[index + 2];
		if (a === b || b === c || a === c || !isVertex(a) || !isVertex(b) || !isVertex(c))
			invalid(path, 'expected three distinct in-range vertex indices per triangle');
	}
}

export type Budget = { vertices: number; triangles: number; terrainTexels: number };

function takeGeometry(budget: Budget, vertices: number, triangles: number, path: string) {
	budget.vertices -= vertices;
	budget.triangles -= triangles;
	if (budget.vertices < 0 || budget.triangles < 0)
		invalid(path, 'frame exceeds the vertex or triangle limit');
}

export function readShape(
	value: unknown,
	path: string,
	registry: MeshRegistry | undefined,
	budget: Budget
): WireShape {
	switch (readTag(value, path)) {
		case 'box': {
			const box = readBox(value, path);
			if (box.size.some((size) => size < 0)) invalid(path, 'expected nonnegative box extents');
			const radius = Math.hypot(box.size[0], box.size[1]) / 2;
			coordinate(Math.abs(box.center[0]) + radius, path);
			coordinate(Math.abs(box.center[1]) + radius, path);
			coordinate(Math.abs(box.center[2]) + box.size[2] / 2, path);
			takeGeometry(budget, 8, 12, path);
			return box;
		}
		case 'prism': {
			const prism = readPrism(value, path);
			const points = prism.polygon.length;
			if (points < 3 || prism.top < prism.base)
				invalid(path, 'expected a prism ring and ordered heights');
			takeGeometry(budget, points * 2, points * 4 - 4, path);
			return prism;
		}
		case 'mesh':
			return readMesh(value, path, registry, budget);
		default:
			return invalid(path, 'expected a box, prism or mesh');
	}
}

function textureAxis(value: unknown, path: string) {
	const axis = coordinate(value, path);
	if (!Number.isInteger(axis) || axis < 1 || axis > defaults.codeMaxTextureAxis)
		invalid(path, `terrain texture axis must be 1–${defaults.codeMaxTextureAxis} texels`);
	return axis;
}

function terrainSamples(value: unknown, path: string, count: number) {
	if (
		!ArrayBuffer.isView(value) ||
		!(value instanceof Float32Array) ||
		Object.getPrototypeOf(value) !== Float32Array.prototype
	)
		invalid(path, 'expected a Float32Array');
	// Read native buffer metadata without observing properties shadowed by the caller.
	const prototype: unknown = Object.getPrototypeOf(Float32Array.prototype);
	const read = (key: string): unknown =>
		Object.getOwnPropertyDescriptor(prototype, key)?.get?.call(value);
	const buffer = read('buffer');
	const offset = read('byteOffset');
	if (!(buffer instanceof ArrayBuffer) || typeof offset !== 'number' || read('length') !== count)
		invalid(path, 'expected four samples per texel over an ArrayBuffer');
	const samples = new Float32Array(buffer, offset, count);
	for (const sample of samples) coordinate(sample, path);
	return new Float32Array(samples);
}

export function readTerrain(value: unknown, path: string, budget: Budget): TerrainField {
	const terrain = readFields(value, path, {
		columns: textureAxis,
		rows: textureAxis,
		width: coordinate,
		depth: coordinate,
		samples: (value: unknown) => value
	});
	required(terrain, path, ['columns', 'rows', 'width', 'depth', 'samples']);
	const texels = terrain.columns * terrain.rows;
	budget.terrainTexels -= texels;
	if (budget.terrainTexels < 0) invalid(path, 'frame exceeds the terrain texture limit');
	if (terrain.width <= 0 || terrain.depth <= 0)
		invalid(path, 'expected positive terrain dimensions');
	return { ...terrain, samples: terrainSamples(terrain.samples, `${path}.samples`, texels * 4) };
}
