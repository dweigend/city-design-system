import { defaults } from '../../../config/object';
import * as geometry from '../geometry';
import type { Bounds3, Vec2, Vec3 } from '../geometry';

const { unitNormalLengthToleranceRatio } = defaults;

/** Metric geometry in XY ground and Z up. Prism rings close implicitly; indices form triangles. */
export type Shape =
	| Readonly<{ kind: 'box'; center: Vec3; size: Vec3; rotation: number }>
	| Readonly<{ kind: 'prism'; polygon: readonly Vec2[]; base: number; top: number }>
	| Readonly<{ kind: 'mesh'; positions: readonly number[]; indices: readonly number[] }>;
/** One shape with an object-local identity and a named slot. */
export type Part = Readonly<{ id: string; slot: string; shape: Shape }>;
/** A named attachment in meters. The optional unit transverse sets roll about the unit normal. */
export type Anchor = Readonly<{ name: string; position: Vec3; normal: Vec3; transverse?: Vec3 }>;
/** Ground dimensions in meters along the object's local axes. */
export type Footprint = Readonly<{ width: number; depth: number }>;
/** Placeable geometry with ordered slots, parts and anchors. */
export type PlaceableObject = Readonly<{
	id: string;
	slots: readonly string[];
	parts: readonly Part[];
	footprint: Footprint;
	anchors: readonly Anchor[];
}>;

const validated = new WeakSet<PlaceableObject>();

function create({ id, slots, parts, footprint, anchors }: PlaceableObject): PlaceableObject {
	const declared = new Set(slots);
	const partIds = new Set<string>();
	const { width, depth } = footprint;
	finite(width);
	finite(depth);
	if (width < 0 || depth < 0) throw new RangeError('Footprint dimensions must be nonnegative');
	const object = Object.freeze({
		id,
		slots: Object.freeze([...slots]),
		parts: Object.freeze(
			Array.from(parts, ({ id, slot, shape }) => {
				if (partIds.has(id)) throw new RangeError(`Duplicate part id "${id}"`);
				if (!declared.has(slot)) throw new RangeError(`Undeclared part slot "${slot}"`);
				partIds.add(id);
				return Object.freeze({ id, slot, shape: copyShape(shape) });
			})
		),
		footprint: Object.freeze({ width, depth }),
		anchors: Object.freeze(Array.from(anchors, copyAnchor))
	});
	validated.add(object);
	return object;
}
/** Creates detached, deeply frozen metric geometry in input order. Invalid fields throw
 * RangeError for numeric or contract violations and TypeError for unknown shapes.
 */
export const PlaceableObject = Object.freeze({
	create,
	/** Checks whether this exact object was validated and deeply frozen by create. */
	isValidated(object: PlaceableObject): boolean {
		return validated.has(object);
	}
});

/** Returns detached world bounds of the parts in meters. Throws RangeError for an empty object. */
export function bounds(object: PlaceableObject): Bounds3 {
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	let sampled = false;
	function include(x: number, y: number, z: number) {
		sampled = true;
		min[0] = Math.min(min[0], x);
		min[1] = Math.min(min[1], y);
		min[2] = Math.min(min[2], z);
		max[0] = Math.max(max[0], x);
		max[1] = Math.max(max[1], y);
		max[2] = Math.max(max[2], z);
	}
	for (const { shape } of object.parts) includeShape(shape, include);
	if (!sampled) throw new RangeError('Cannot bound an object without parts');
	return { min, max };
}

/** Rotates about the world Z axis in radians, then translates in meters. Returns a detached,
 * frozen object with the same identity, order and local footprint. Anchor directions only rotate.
 * Non-finite motion or resulting coordinates throw RangeError.
 */
// Exact arithmetic: The translation has three coordinates.
export function move(object: PlaceableObject, translation: Vec3, radians: number): PlaceableObject {
	validateVector(translation, 3);
	finite(radians);
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	const rotate = ([x, y, z]: Vec3): Vec3 => [x * cos - y * sin, x * sin + y * cos, z];
	const point = (position: Vec3) => geometry.sum(rotate(position), translation);
	return create({
		...object,
		parts: object.parts.map((part) => ({ ...part, shape: moveShape(part.shape, point, radians) })),
		anchors: object.anchors.map(({ name, position, normal, transverse }) => ({
			name,
			position: point(position),
			normal: rotate(normal),
			...(transverse === undefined ? {} : { transverse: rotate(transverse) })
		}))
	});
}

function finite(value: number): number {
	if (!Number.isFinite(value)) throw new RangeError('Expected finite numbers');
	return value;
}

function validateVector(value: Vec2 | Vec3, arity: 2 | 3): void {
	if (!geometry.isFiniteVector(value, arity))
		throw new RangeError(`Expected ${arity} finite coordinates`);
}

function copyVector<T extends Vec2 | Vec3>(value: T, arity: T['length']): T {
	validateVector(value, arity);
	const copy: number[] = [];
	for (let i = 0; i < arity; i++) copy.push(finite(value[i]));
	// The indexed copy has the validated arity and contains only finite coordinates.
	return Object.freeze(copy) as unknown as T;
}

// Exact arithmetic: Anchor positions and directions have three coordinates.
function copyAnchor({ name, position, normal, transverse }: Anchor): Anchor {
	const direction = copyVector(normal, 3);
	if (Math.abs(geometry.length(direction) - 1) > unitNormalLengthToleranceRatio)
		throw new RangeError(`Anchor "${name}" requires a unit normal`);
	const anchor = { name, position: copyVector(position, 3), normal: direction };
	if (transverse === undefined) return Object.freeze(anchor);
	const across = copyVector(transverse, 3);
	if (
		Math.abs(geometry.length(across) - 1) > unitNormalLengthToleranceRatio ||
		Math.abs(geometry.dotProduct(direction, across)) > unitNormalLengthToleranceRatio
	)
		throw new RangeError(`Anchor "${name}" requires a unit transverse orthogonal to its normal`);
	return Object.freeze({ ...anchor, transverse: across });
}

// Exact arithmetic: each mesh position has one component per axis.
const coordinateStride = /* Exact arithmetic: XYZ coordinate stride. */ 3;
// Exact arithmetic: each mesh face is a triangle with three indices.
const triangleVertexCount = /* Exact arithmetic: vertices per triangle. */ 3;

type MeshShape = Extract<Shape, { kind: 'mesh' }>;
const meshArrays = new WeakMap<MeshShape, Omit<MeshShape, 'kind'>>();
type PackedMesh = Readonly<{
	positions: Float64Array<ArrayBuffer>;
	indices: Uint32Array<ArrayBuffer>;
}>;
const packedMeshes = new WeakMap<MeshShape, PackedMesh>();

/** Takes ownership of packed projection buffers. Public arrays remain immutable and are
 * materialized only for callers that read them. The producer owns geometry validation. */
export function createPackedMesh({ positions, indices }: PackedMesh): MeshShape {
	let points: readonly number[] | undefined;
	let triangles: readonly number[] | undefined;
	const shape: MeshShape = Object.freeze({
		kind: 'mesh',
		get positions() {
			return (points ??= Object.freeze(Array.from(positions)));
		},
		get indices() {
			return (triangles ??= Object.freeze(Array.from(indices)));
		}
	});
	packedMeshes.set(shape, { positions, indices });
	return shape;
}

/** Borrows trusted packed views for projection. Callers must never change or detach them. */
export function readPackedMesh(shape: MeshShape) {
	return packedMeshes.get(shape);
}

/** Identifies an immutable mesh produced by the validated object factory. */
export function hasMeshBuffers(shape: MeshShape) {
	return meshArrays.has(shape);
}

/** Copies mesh coordinates in meters and triangle indices into detached transfer buffers.
 * Both arrays preserve double precision, including signed zero. */
export function readMeshBuffers(shape: MeshShape) {
	const { positions, indices } = packedMeshes.get(shape) ?? meshArrays.get(shape) ?? shape;
	return { positions: new Float64Array(positions), indices: new Float64Array(indices) };
}

function copyMesh({ positions, indices }: MeshShape): MeshShape {
	const vertexCount = positions.length / coordinateStride;
	if (
		positions.length % coordinateStride ||
		!indices.length ||
		indices.length % triangleVertexCount
	)
		throw new RangeError('Mesh requires XYZ positions and nonempty index triples');
	// Materialize custom iterators as before. Ordinary arrays can be copied without callbacks.
	const inputIndices =
		indices[Symbol.iterator] === Array.prototype[Symbol.iterator] ? indices : [...indices];
	const triangles: number[] = [];
	for (let i = 0; i < inputIndices.length; i++) {
		const index = inputIndices[i];
		if (!Number.isInteger(index) || index < 0 || index >= vertexCount)
			throw new RangeError('Mesh index is outside its vertex array');
		triangles.push(index);
	}
	for (let offset = 0; offset < triangles.length; offset += triangleVertexCount) {
		const a = triangles[offset];
		const b = triangles[offset + 1];
		const c = triangles[offset + 2];
		if (a === b || b === c || a === c) throw new RangeError('Mesh triangle repeats a vertex index');
	}
	const inputPositions =
		positions[Symbol.iterator] === Array.prototype[Symbol.iterator] ? positions : [...positions];
	const points: number[] = [];
	for (let i = 0; i < inputPositions.length; i++) points.push(finite(inputPositions[i]));
	// Freeze only the public array views when read. Eagerly freezing densely packed arrays
	// can move each entry to property storage. Transfer buffers never expose this storage.
	let publicPoints: readonly number[] | undefined;
	let publicTriangles: readonly number[] | undefined;
	const mesh: MeshShape = Object.freeze({
		kind: 'mesh',
		get positions() {
			return (publicPoints ??= Object.freeze(points));
		},
		get indices() {
			return (publicTriangles ??= Object.freeze(triangles));
		}
	});
	meshArrays.set(mesh, { positions: points, indices: triangles });
	return mesh;
}

// Exact arithmetic: Boxes use XYZ tuples and prism footprints use XY tuples.
function copyShape(shape: Shape): Shape {
	switch (shape.kind) {
		case 'box': {
			const { kind, rotation } = shape;
			const center = copyVector(shape.center, 3);
			const size = copyVector(shape.size, 3);
			finite(rotation);
			if (size.some((extent) => extent < 0)) throw new RangeError('Box size must be nonnegative');
			return Object.freeze({ kind, center, size, rotation });
		}
		case 'prism': {
			const { kind, base, top } = shape;
			const polygon = Array.from(shape.polygon, (point) => copyVector(point, 2));
			finite(base);
			finite(top);
			if (polygon.length < triangleVertexCount || top < base)
				throw new RangeError('Invalid prism polygon or heights');
			return Object.freeze({ kind, polygon: Object.freeze(polygon), base, top });
		}
		case 'mesh':
			return copyMesh(shape);
		default:
			throw new TypeError('Unknown object shape');
	}
}

type PointTransform = (point: Vec3) => Vec3;

type IncludePoint = (x: number, y: number, z: number) => void;

function includeShape(shape: Shape, include: IncludePoint) {
	switch (shape.kind) {
		case 'box': {
			const [width, depth, height] = shape.size;
			const cos = Math.abs(Math.cos(shape.rotation));
			const sin = Math.abs(Math.sin(shape.rotation));
			const x = cos * (width / 2) + sin * (depth / 2);
			const y = sin * (width / 2) + cos * (depth / 2);
			const extent: Vec3 = [x, y, height / 2];
			include(...geometry.displacement(extent, shape.center));
			include(...geometry.sum(shape.center, extent));
			break;
		}
		case 'prism':
			for (const [x, y] of shape.polygon) include(x, y, shape.base);
			include(...shape.polygon[0], shape.top);
			break;
		case 'mesh': {
			const { positions, indices } = packedMeshes.get(shape) ?? meshArrays.get(shape) ?? shape;
			for (const index of indices) {
				const offset = index * coordinateStride;
				include(positions[offset], positions[offset + 1], positions[offset + coordinateStride - 1]);
			}
			break;
		}
	}
}

// Exact arithmetic: rotation about Z lets the prism footprint and height be moved independently.
const axisOrigin = /* Exact arithmetic: local rotation origin. */ 0;

function moveShape(shape: Shape, point: PointTransform, radians: number): Shape {
	switch (shape.kind) {
		case 'box':
			return { ...shape, center: point(shape.center), rotation: shape.rotation + radians };
		case 'prism':
			return {
				kind: 'prism',
				polygon: shape.polygon.map(([x, y]) => {
					const [movedX, movedY] = point([x, y, axisOrigin]);
					return [movedX, movedY];
				}),
				base: point([axisOrigin, axisOrigin, shape.base])[2],
				top: point([axisOrigin, axisOrigin, shape.top])[2]
			};
		case 'mesh': {
			const source = meshArrays.get(shape) ?? shape;
			const packed = packedMeshes.get(shape);
			const xyz = packed?.positions ?? source.positions;
			const positions = new Array<number>(xyz.length);
			for (let offset = 0; offset < xyz.length; offset += coordinateStride) {
				const [x, y, z] = point([xyz[offset], xyz[offset + 1], xyz[offset + coordinateStride - 1]]);
				positions[offset] = x;
				positions[offset + 1] = y;
				positions[offset + coordinateStride - 1] = z;
			}
			return { kind: 'mesh', positions, indices: source.indices };
		}
	}
}
