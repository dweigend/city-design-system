import { required } from '$lib/core/invariant';
import { createPackedMesh, readMeshBuffers, readPackedMesh, type Shape } from '$lib/core/object';
import type { Drawable } from '$lib/scene/surface';
import type { StudyWireDrawable } from './study-wire';

function sameNumbers(a?: ArrayLike<number>, b?: ArrayLike<number>) {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
	return true;
}

type ComparableShape =
	| Exclude<Shape, { kind: 'mesh' }>
	| { kind: 'mesh'; positions: ArrayLike<number>; indices: ArrayLike<number> };

function sameShape(a: ComparableShape, b: ComparableShape) {
	if (a === b) return true;
	if (a.kind === 'mesh' && b.kind === 'mesh')
		return sameNumbers(a.positions, b.positions) && sameNumbers(a.indices, b.indices);
	if (a.kind === 'box' && b.kind === 'box')
		return (
			a.rotation === b.rotation && sameNumbers(a.center, b.center) && sameNumbers(a.size, b.size)
		);
	return (
		a.kind === 'prism' &&
		b.kind === 'prism' &&
		a.base === b.base &&
		a.top === b.top &&
		a.polygon.length === b.polygon.length &&
		a.polygon.every((point, i) => sameNumbers(point, b.polygon[i]))
	);
}

/** One reply owns both arenas. Drawables sharing a mesh share its views within the reply. */
function packStudyDrawList(drawables: readonly Drawable[]) {
	const meshes = new Map<Shape, { positions: Float64Array; indices: Float64Array | Uint32Array }>();
	let pointCount = 0;
	let indexCount = 0;
	for (const { shape } of drawables) {
		if (shape.kind !== 'mesh' || meshes.has(shape)) continue;
		const buffers = readPackedMesh(shape) ?? readMeshBuffers(shape);
		meshes.set(shape, buffers);
		pointCount += buffers.positions.length;
		indexCount += buffers.indices.length;
	}
	const positions = new Float64Array(pointCount);
	const indices = new Uint32Array(indexCount);
	const views = new Map<Shape, StudyWireDrawable['shape']>();
	let point = 0;
	let index = 0;
	for (const [shape, data] of meshes) {
		positions.set(data.positions, point);
		indices.set(data.indices, index);
		const nextPoint = point + data.positions.length;
		const nextIndex = index + data.indices.length;
		views.set(shape, {
			kind: 'mesh',
			positions: positions.subarray(point, nextPoint),
			indices: indices.subarray(index, nextIndex)
		});
		point = nextPoint;
		index = nextIndex;
	}
	return { views, meshes, transfers: meshes.size ? [positions.buffer, indices.buffer] : [] };
}

/** Keys survive re-projection with equal geometry, even when the worker produced a new shape. */
export function createStudyDrawListPacker() {
	type Held = { source: Shape; comparable: ComparableShape; key: number };
	let previous = new Map<string, Held>();
	let nextKey = 0;
	return (drawables: readonly Drawable[]) => {
		const { meshes, views, transfers } = packStudyDrawList(drawables);
		const next = new Map<string, Held>();
		const shared = new Map<Shape, Held>();
		const priorBySource = new Map<Shape, Held>();
		for (const held of previous.values()) priorBySource.set(held.source, held);
		// First pass: exact source-shape reference match takes precedence over equal-geometry fallback.
		for (const { shape } of drawables) {
			if (shared.has(shape)) continue;
			const prior = priorBySource.get(shape);
			if (!prior) continue;
			const buffers = meshes.get(shape);
			const comparable = buffers ? { kind: 'mesh' as const, ...buffers } : shape;
			shared.set(shape, { source: shape, comparable, key: prior.key });
		}
		// Second pass: equal-geometry fallback by drawable ID for newly rebuilt equivalent shapes.
		for (const { id, shape } of drawables) {
			if (shared.has(shape)) continue;
			const prior = previous.get(id);
			if (!prior) continue;
			const buffers = meshes.get(shape);
			const comparable = buffers ? { kind: 'mesh' as const, ...buffers } : shape;
			if (sameShape(prior.comparable, comparable))
				shared.set(shape, { source: shape, comparable, key: prior.key });
		}
		const drawList = drawables.map(({ shape, ...part }): StudyWireDrawable => {
			const buffers = meshes.get(shape);
			// Compare worker-owned buffers, since posting the wire views detaches their arenas.
			const comparable = buffers ? { kind: 'mesh' as const, ...buffers } : shape;
			const held = shared.get(shape) ?? { source: shape, comparable, key: ++nextKey };
			shared.set(shape, held);
			next.set(part.id, held);
			return {
				...part,
				shapeKey: held.key,
				shape: shape.kind === 'mesh' ? required(views.get(shape), 'packed study mesh') : shape
			};
		});
		previous = next;
		return { drawList, transfers };
	};
}

/** Reuses shapes and stroke data from the most recent accepted draw list. */
export function createStudyDrawListReader() {
	let shapes = new Map<number, Shape>();
	let parts = new Map<string, Drawable>();
	return (drawList: readonly StudyWireDrawable[]): readonly Drawable[] => {
		const nextShapes = new Map<number, Shape>();
		const nextParts = new Map<string, Drawable>();
		const drawables = drawList.map(({ shape, shapeKey, ...part }) => {
			const held =
				nextShapes.get(shapeKey) ??
				shapes.get(shapeKey) ??
				(shape.kind === 'mesh'
					? createPackedMesh({ positions: shape.positions.slice(), indices: shape.indices.slice() })
					: shape);
			nextShapes.set(shapeKey, held);
			const prior = parts.get(part.id);
			const drawable = {
				...part,
				shape: held,
				creaseGroups: sameNumbers(prior?.creaseGroups, part.creaseGroups)
					? prior?.creaseGroups
					: part.creaseGroups,
				strokeSegments: sameNumbers(prior?.strokeSegments, part.strokeSegments)
					? prior?.strokeSegments
					: part.strokeSegments
			};
			nextParts.set(part.id, drawable);
			return drawable;
		});
		shapes = nextShapes;
		parts = nextParts;
		return drawables;
	};
}
