import {
	Box3,
	BufferGeometry,
	BufferAttribute,
	Frustum,
	Matrix4,
	Vector3,
	type Camera,
	type InterleavedBuffer,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	Mesh,
	Sphere,
	type Group,
	Object3D
} from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import { defaults } from '../../../config/stage';
import { lineGeometry } from './edges';
import {
	renderOrder,
	segmentData,
	type PartTemplate,
	readTemplateMesh,
	readTemplateOrigin,
	type ProjectedPart,
	type StrokeSource
} from './part';
import type { batchMaterials, PartLook } from './rows';

export type BatchedPart = ProjectedPart & {
	row: number;
	tieOrder?: number;
	globalFill?: boolean;
	look?: Pick<
		PartLook,
		'opacity' | 'strokeOpacity' | 'hidden' | 'visible' | 'veil' | 'scale' | 'offset' | 'planar'
	> & { glass: boolean };
};
type Materials = ReturnType<typeof batchMaterials>;
type Range = { start: number; count: number };

export function chunkKey(part: ProjectedPart) {
	let { bounds } = part;
	if (bounds.isEmpty()) {
		bounds = new Box3();
		for (const source of part.sources) bounds.union(source.bounds);
	}
	const { min, max } = bounds;
	const size = defaults.chunkSizeM;
	if (
		bounds.isEmpty() ||
		max.x - min.x > size ||
		max.y - min.y > size ||
		part.drawable.finish === 'terrain'
	)
		return 'background';
	return `${Math.floor((min.x + max.x) / (2 * size))}/${Math.floor((min.y + max.y) / (2 * size))}`;
}

export function displayedBounds(
	part: ProjectedPart,
	output: Box3,
	scale: number,
	offset: number,
	planar?: PartLook['planar']
) {
	output.copy(part.bounds);
	for (const { line } of part.individual) {
		const geometry = line.geometry;
		if (!geometry.boundingBox) geometry.computeBoundingBox();
		if (geometry.boundingBox) output.union(geometry.boundingBox);
	}
	return transformBounds(output, scale, offset, planar);
}

export function displayedStrokeBounds(
	source: StrokeSource,
	output: Box3,
	scale: number,
	offset: number,
	planar?: PartLook['planar']
) {
	return transformBounds(output.copy(source.bounds), scale, offset, planar);
}

function transformBounds(output: Box3, scale: number, offset: number, planar?: PartLook['planar']) {
	if (!output.isEmpty()) {
		const low = output.min.z * scale + offset;
		const high = output.max.z * scale + offset;
		output.min.z = Math.min(low, high);
		output.max.z = Math.max(low, high);
		if (planar) {
			const [a, b, c, d, x, y] = planar;
			const { min, max } = output;
			const minX = Math.min(a * min.x, a * max.x) + Math.min(c * min.y, c * max.y) + x;
			const maxX = Math.max(a * min.x, a * max.x) + Math.max(c * min.y, c * max.y) + x;
			const minY = Math.min(b * min.x, b * max.x) + Math.min(d * min.y, d * max.y) + y;
			const maxY = Math.max(b * min.x, b * max.x) + Math.max(d * min.y, d * max.y) + y;
			min.set(minX, minY, min.z);
			max.set(maxX, maxY, max.z);
		}
	}
	return output;
}

const xyz = /* Exact arithmetic: components per vertex or normal. */ 3;
const scalar = /* Exact arithmetic: one component per owner or index. */ 1;
const segmentStride = /* Exact arithmetic: two XYZ endpoints per segment. */ 6;
const firstUint32Index = /* Exact arithmetic: reserved maximum uint16 index. */ 0xffff;
const first = /* Exact arithmetic: first buffer index or empty count. */ 0;
const growth = /* Exact arithmetic: geometric buffer growth doubles capacity. */ 2;

function freeList(capacity: number) {
	const holes: Range[] = [];
	let end = 0;
	return {
		capacity,
		get end() {
			return end;
		},
		take(count: number): Range | undefined {
			const index = holes.findIndex((hole) => hole.count >= count);
			if (index >= 0) {
				const hole = holes[index];
				const range = { start: hole.start, count };
				hole.start += count;
				hole.count -= count;
				if (!hole.count) holes.splice(index, 1);
				return range;
			}
			if (end + count > capacity) return;
			const range = { start: end, count };
			end += count;
			return range;
		},
		release({ start, count }: Range) {
			let index = holes.findIndex((hole) => hole.start > start);
			if (index < 0) index = holes.length;
			const previous = holes[index - 1];
			const next = holes[index];
			if (previous && previous.start + previous.count === start) {
				start = previous.start;
				count += previous.count;
				holes.splice(--index, 1);
			}
			if (next && start + count === next.start) {
				count += next.count;
				holes.splice(index, 1);
			}
			if (start + count === end) end = start;
			else
				holes.splice(index, /* Exact arithmetic: insert without deleting a hole. */ 0, {
					start,
					count
				});
		}
	};
}

function grownCapacity(needed: number, previous = first) {
	return needed > previous ? Math.max(needed, previous * growth) : previous;
}

// In r187 DynamicDrawUsage also uploads unchanged attributes. Versioned ranges are sufficient.
function mark(
	attribute: BufferAttribute | InterleavedBuffer,
	{ start, count }: Range,
	stride: number
) {
	if (!count) return;
	attribute.addUpdateRange(start * stride, count * stride);
	attribute.needsUpdate = true;
}

type FillRange = Range & { vertices: Range };

function fillBatch(
	parts: readonly BatchedPart[],
	materials: Materials,
	previous?: FillBatch
): FillBatch {
	let vertexCount = 0;
	let indexCount = 0;
	for (const { arrays } of parts) {
		if (!arrays) continue;
		vertexCount += arrays.positions.length / xyz;
		indexCount += arrays.indices.length;
	}
	const vertices = freeList(grownCapacity(vertexCount, previous?.vertices.capacity));
	const indices = freeList(grownCapacity(indexCount, previous?.indices.capacity));
	const positions = new BufferAttribute(new Float32Array(vertices.capacity * xyz), xyz);
	const normals = new BufferAttribute(new Float32Array(vertices.capacity * xyz), xyz);
	const owners = new BufferAttribute(new Uint32Array(vertices.capacity), scalar);
	const index = new BufferAttribute(
		vertices.capacity <= firstUint32Index
			? new Uint16Array(indices.capacity)
			: new Uint32Array(indices.capacity),
		scalar
	);
	const geometry = new BufferGeometry()
		.setAttribute('position', positions)
		.setAttribute('normal', normals)
		.setAttribute('aPartIndex', owners)
		.setIndex(index);
	const opaque = previous?.opaque ?? new Mesh(geometry, materials.opaque);
	opaque.geometry = geometry;
	opaque.renderOrder = renderOrder(parts[0].drawable);
	const sphere = new Sphere();
	geometry.boundingSphere = sphere;
	const fill = {
		opaque,
		geometry,
		ranges: new Map<BatchedPart, FillRange>(),
		sphere,
		vertices,
		indices,
		positions,
		normals,
		owners,
		index
	};
	for (const part of parts) writeFill(fill, part, false);
	geometry.setDrawRange(first, indices.end);
	return fill;
}

type FillBatch = {
	opaque: Mesh<BufferGeometry, Materials['opaque']>;
	geometry: BufferGeometry;
	ranges: Map<BatchedPart, FillRange>;
	sphere: Sphere;
	vertices: ReturnType<typeof freeList>;
	indices: ReturnType<typeof freeList>;
	positions: BufferAttribute;
	normals: BufferAttribute;
	owners: BufferAttribute;
	index: BufferAttribute;
};

function writeFill(fill: FillBatch, part: BatchedPart, update: boolean) {
	const source = part.arrays;
	if (!source) return false;
	const vertices = fill.vertices.take(source.positions.length / xyz);
	if (!vertices) return false;
	const indices = fill.indices.take(source.indices.length);
	if (!indices) {
		fill.vertices.release(vertices);
		return false;
	}
	const { start, count } = indices;
	fill.positions.array.set(source.positions, vertices.start * xyz);
	fill.normals.array.set(source.normals, vertices.start * xyz);
	fill.owners.array.fill(part.row, vertices.start, vertices.start + vertices.count);
	for (let i = 0; i < count; i++) fill.index.array[start + i] = vertices.start + source.indices[i];
	fill.ranges.set(part, { start, count, vertices });
	if (update) {
		mark(fill.positions, vertices, xyz);
		mark(fill.normals, vertices, xyz);
		mark(fill.owners, vertices, scalar);
		markSourceIndex(fill.index, indices);
	}
	return true;
}

function releaseFillRange(fill: FillBatch, part: BatchedPart, range: FillRange) {
	fill.ranges.delete(part);
	fill.vertices.release(range.vertices);
	fill.indices.release(range);
	// A hole in the live draw range consists of degenerate triangles.
	fill.index.array.fill(first, range.start, range.start + range.count);
	markSourceIndex(fill.index, range);
}

function markSourceIndex(index: BufferAttribute, range: Range) {
	// The sorted streams can read this index for many frames without uploading it.
	const pending = index.updateRanges[0];
	if (!pending) {
		mark(index, range, scalar);
		return;
	}
	const start = Math.min(pending.start, range.start);
	const end = Math.max(pending.start + pending.count, range.start + range.count);
	pending.start = start;
	pending.count = end - start;
	index.needsUpdate = true;
}

function releaseFillGeometry({ geometry, positions, normals, owners, index }: FillBatch) {
	// A translucent-only arena can upload shared attributes without rendering its owning geometry.
	// WebGPU registers attribute disposal on upload, independently of the geometry listener.
	for (const attribute of [positions, normals, owners, index]) attribute.dispose();
	geometry.dispose();
}

type StrokeMember = { part: BatchedPart; source: StrokeSource };
type StrokeKind = StrokeSource['kind'];

function strokeBatch(
	kind: StrokeKind,
	members: readonly StrokeMember[],
	materials: Materials,
	previous?: StrokeBatch
) {
	const count = members.reduce(
		(sum, { source }) => sum + source.edges.segments.length / segmentStride,
		0
	);
	const arena = freeList(grownCapacity(count, previous?.arena.capacity));
	const normalCount = kind === 'explicit' ? 0 : arena.capacity * xyz;
	const geometry = lineGeometry({
		segments: new Float32Array(arena.capacity * segmentStride),
		fronts: new Float32Array(normalCount),
		backs: new Float32Array(normalCount)
	});
	geometry.boundingSphere = new Sphere();
	const owners = new InstancedBufferAttribute(new Uint32Array(arena.capacity), scalar);
	geometry.setAttribute('aPartIndex', owners);
	const endpoints = segmentData(geometry);
	const front = normalCount ? (geometry.getAttribute('edgeFront') as BufferAttribute) : undefined;
	const back = normalCount ? (geometry.getAttribute('edgeBack') as BufferAttribute) : undefined;
	const painters = {
		explicit: [materials.front, materials.back],
		edge: [materials.crease, materials.outer],
		grid: [materials.grid],
		rim: [materials.rim]
	}[kind];
	const lines = painters.map((material, index) => {
		const line = previous?.lines[index] ?? new LineSegments2(geometry, material);
		line.geometry = geometry;
		line.renderOrder =
			kind === 'explicit'
				? defaults.stageExplicitStrokeOrder
				: defaults.stageDerivedStrokeBaseOrder + index;
		return line;
	});
	const stroke = {
		geometry,
		lines,
		members: new Map<StrokeSource, StrokeMember & Range>(),
		arena,
		owners,
		endpoints,
		front,
		back
	};
	for (const member of members) writeStroke(stroke, member, false);
	geometry.instanceCount = arena.end;
	return stroke;
}

type StrokeBatch = {
	geometry: ReturnType<typeof lineGeometry>;
	lines: LineSegments2[];
	members: Map<StrokeSource, StrokeMember & Range>;
	arena: ReturnType<typeof freeList>;
	owners: InstancedBufferAttribute;
	endpoints: ReturnType<typeof segmentData>;
	front?: BufferAttribute;
	back?: BufferAttribute;
};

function writeStroke(stroke: StrokeBatch, member: StrokeMember, update: boolean) {
	const {
		source: { edges },
		part
	} = member;
	const range = stroke.arena.take(edges.segments.length / segmentStride);
	if (!range) return false;
	const { start, count } = range;
	stroke.endpoints.array.set(edges.segments, start * segmentStride);
	stroke.front?.array.set(edges.fronts, start * xyz);
	stroke.back?.array.set(edges.backs, start * xyz);
	stroke.owners.array.fill(part.row, start, start + count);
	stroke.members.set(member.source, { ...member, ...range });
	if (update) {
		mark(stroke.endpoints, range, segmentStride);
		if (stroke.front) mark(stroke.front, range, xyz);
		if (stroke.back) mark(stroke.back, range, xyz);
		mark(stroke.owners, range, scalar);
	}
	return true;
}

function releaseStrokeRange(
	stroke: StrokeBatch,
	member: StrokeMember & Range,
	inactiveRow: number
) {
	stroke.members.delete(member.source);
	stroke.arena.release(member);
	// The zero row has an empty time interval. No ribbon is rasterized, even after its old owner is reused.
	stroke.owners.array.fill(inactiveRow, member.start, member.start + member.count);
	mark(stroke.owners, member, scalar);
}

function refreshStrokes(
	{ geometry, lines, members }: ReturnType<typeof strokeBatch>,
	box: Box3,
	scratch: Box3
) {
	box.makeEmpty();
	let front = false;
	let back = false;
	for (const member of members.values()) {
		const {
			part: { look },
			source
		} = member;
		if (!look) continue;
		if (look.visible && (source.kind !== 'explicit' || look.strokeOpacity > 0)) {
			front = true;
			back ||= source.kind !== 'explicit' || look.hidden > 0;
			box.union(displayedStrokeBounds(source, scratch, look.scale, look.offset, look.planar));
		}
	}
	if (geometry.boundingSphere) box.getBoundingSphere(geometry.boundingSphere);
	lines[0].visible = front;
	if (lines[1]) lines[1].visible = back;
}

/** Each sortable range owns a geometry wrapper and borrows its buffers from the tile. */
function rangeGeometry(geometry: BufferGeometry, { start, count }: Range) {
	const view = new BufferGeometry();
	view.attributes = { ...geometry.attributes };
	view.setIndex(geometry.index);
	view.setDrawRange(start, count);
	return view;
}

const rangeOrder = new WeakMap<Object3D, number>();

type RenderItem = {
	groupOrder: number | null;
	renderOrder: number | null;
	z: number | null;
	id: number | null;
	object: Object3D | null;
};

function transparentTieOrder({ object, id }: RenderItem) {
	return (object ? rangeOrder.get(object) : undefined) ?? id ?? 0;
}

/** Preserve Three's group, pass and depth order, including the original tie order of a
 * translucent range when its mesh has been released and brought back. */
export function sortTranslucent(a: RenderItem, b: RenderItem) {
	return (
		(a.groupOrder ?? 0) - (b.groupOrder ?? 0) ||
		(a.renderOrder ?? 0) - (b.renderOrder ?? 0) ||
		(b.z ?? 0) - (a.z ?? 0) ||
		transparentTieOrder(a) - transparentTieOrder(b)
	);
}

type OrderedRange = {
	range: FillRange;
	sphere: Sphere;
	veil: boolean;
	depth: number;
	order: number;
};

/** A camera-ordered index stream borrows the arena's vertices. Retained ranges at the
 * same destination need no upload, even if the camera or another range changed. */
function writeOrder(
	index: BufferAttribute,
	source: BufferAttribute,
	previous: Map<number, Range>,
	ranges: Iterable<Range>
) {
	const next = new Map<number, Range>();
	let cursor = 0;
	let pending: Range | undefined;
	for (const range of ranges) {
		next.set(cursor, range);
		if (previous.get(cursor) !== range) {
			index.array.set(source.array.subarray(range.start, range.start + range.count), cursor);
			if (pending && pending.start + pending.count === cursor) {
				pending.count += range.count;
			} else {
				if (pending) mark(index, pending, scalar);
				pending = { start: cursor, count: range.count };
			}
		}
		cursor += range.count;
	}
	if (pending) mark(index, pending, scalar);
	return { spans: next, count: cursor };
}

function orderedFill(fill: FillBatch, materials: Materials, group: Group) {
	function pass(material: Materials['alpha'], renderOrder: number) {
		const geometry = new BufferGeometry();
		geometry.attributes = { ...fill.geometry.attributes };
		const Type = fill.index.array instanceof Uint16Array ? Uint16Array : Uint32Array;
		const index = new BufferAttribute(new Type(fill.indices.capacity), scalar);
		geometry.setIndex(index);
		geometry.boundingSphere = fill.sphere;
		geometry.setDrawRange(first, first);
		const mesh = new Mesh(geometry, material);
		mesh.frustumCulled = false;
		mesh.renderOrder = renderOrder;
		group.add(mesh);
		return { mesh, index, geometry, spans: new Map<number, Range>() };
	}
	const body = pass(materials.alpha, fill.opaque.renderOrder);
	const veil = pass(materials.veil, defaults.stageVeilOrder);
	const view = new Matrix4();
	const previous = new Matrix4();
	const center = new Vector3();
	const frustum = new Frustum();
	let entries: OrderedRange[] = [];
	let dirty = true;

	function write(camera: Camera) {
		view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		if (!dirty && previous.equals(view)) return;
		previous.copy(view);
		dirty = false;
		frustum.setFromProjectionMatrix(view, camera.coordinateSystem, camera.reversedDepth);
		const visible = [];
		for (const entry of entries) {
			if (!frustum.intersectsSphere(entry.sphere)) continue;
			entry.depth = center.copy(entry.sphere.center).applyMatrix4(view).z;
			visible.push(entry);
		}
		visible.sort((a, b) => b.depth - a.depth || a.order - b.order);
		const bodyOrder = writeOrder(
			body.index,
			fill.index,
			body.spans,
			visible.map(({ range }) => range)
		);
		const veilOrder = writeOrder(
			veil.index,
			fill.index,
			veil.spans,
			visible.flatMap(({ range, veil }) => (veil ? [range] : []))
		);
		body.spans = bodyOrder.spans;
		veil.spans = veilOrder.spans;
		body.geometry.setDrawRange(first, bodyOrder.count);
		veil.geometry.setDrawRange(first, veilOrder.count);
	}
	for (const { mesh } of [body, veil])
		mesh.onBeforeRender = (_renderer, _scene, camera) => write(camera);
	return {
		refresh(next: OrderedRange[]) {
			entries = next;
			dirty = true;
			body.mesh.visible = next.length > 0;
			veil.mesh.visible = next.some(({ veil }) => veil);
		},
		hide() {
			body.mesh.visible = veil.mesh.visible = false;
		},
		delete() {
			for (const { mesh, geometry } of [body, veil]) {
				mesh.removeFromParent();
				mesh.dispose();
				geometry.attributes = {};
				geometry.dispose();
			}
		}
	};
}

type AlphaRange = { body: Mesh; sphere: Sphere; veil?: Mesh };

/** One fill mesh per repeated template, plus sortable one-instance views when its
 * rows become translucent. Lines retain their existing world-space crease sources. */
type InstancePart = BatchedPart & { template: PartTemplate };

function packInstances(
	parts: readonly InstancePart[],
	materials: Materials,
	group: Group,
	smooth: boolean
) {
	const first = parts[0];
	const template = readTemplateMesh(first.drawable, first.template, smooth);
	const position = new BufferAttribute(template.positions, xyz);
	const normal = new BufferAttribute(template.normals, xyz);
	const index = new BufferAttribute(
		position.count <= firstUint32Index ? new Uint16Array(template.indices) : template.indices,
		scalar
	);
	const sphere = new Sphere();
	const box = new Box3();
	const scratch = new Box3();

	function geometry(owners: Uint32Array, origins: Float32Array) {
		const view = new InstancedBufferGeometry();
		view.instanceCount = owners.length;
		view.setAttribute('position', position);
		view.setAttribute('normal', normal);
		view.setAttribute('aPartIndex', new InstancedBufferAttribute(owners, scalar));
		view.setAttribute('aTemplateOrigin', new InstancedBufferAttribute(origins, xyz));
		view.setIndex(index);
		return view;
	}
	const owners = Uint32Array.from(parts, ({ row }) => row);
	const origins = new Float32Array(parts.length * xyz);
	for (const [i, part] of parts.entries())
		origins.set(readTemplateOrigin(part.drawable, part.template), i * xyz);
	const opaque = new Mesh(geometry(owners, origins), materials.instanceOpaque);
	opaque.geometry.boundingSphere = sphere;
	opaque.renderOrder = renderOrder(parts[0].drawable);
	group.add(opaque);

	const alpha = new Map<
		BatchedPart,
		{ fill: Mesh<InstancedBufferGeometry>; sphere: Sphere; veil?: Mesh }
	>();
	let ownerBytes = owners.byteLength + origins.byteLength;
	function release(mesh: Mesh) {
		mesh.removeFromParent();
		mesh.dispose();
	}

	return {
		parts,
		get bytes() {
			return (
				template.positions.byteLength +
				template.normals.byteLength +
				index.array.byteLength +
				ownerBytes
			);
		},
		refresh() {
			box.makeEmpty();
			for (const part of parts) {
				const look = part.look;
				if (!look) continue;
				displayedBounds(part, scratch, look.scale, look.offset, look.planar);
				if (look.opacity >= 1) box.union(scratch);
				const translucent = look.opacity > 0 && look.opacity < 1;
				let pass = alpha.get(part);
				if (!pass && translucent) {
					const row = Uint32Array.of(part.row);
					const origin = Float32Array.from(readTemplateOrigin(part.drawable, part.template));
					const view = geometry(row, origin);
					const sphere = new Sphere();
					view.boundingSphere = sphere;
					const fill = new Mesh(view, materials.instanceAlpha);
					fill.renderOrder = opaque.renderOrder;
					rangeOrder.set(fill, part.tieOrder ?? fill.id);
					group.add(fill);
					alpha.set(part, (pass = { fill, sphere }));
					ownerBytes += row.byteLength + origin.byteLength;
				}
				if (!pass) continue;
				pass.fill.visible = translucent;
				pass.fill.material = look.glass ? materials.instanceGlass : materials.instanceAlpha;
				if (translucent) scratch.getBoundingSphere(pass.sphere);
				if (look.veil && !pass.veil) {
					pass.veil = new Mesh(pass.fill.geometry, materials.instanceVeil);
					pass.veil.renderOrder = defaults.stageVeilOrder;
					rangeOrder.set(pass.veil, part.tieOrder ?? pass.veil.id);
					group.add(pass.veil);
				}
				if (pass.veil) pass.veil.visible = translucent && look.veil;
			}
			opaque.visible = !box.isEmpty();
			box.getBoundingSphere(sphere);
		},
		delete() {
			for (const { fill, veil } of alpha.values()) {
				if (veil) release(veil);
				release(fill);
				// Alpha owns only the two per-instance attributes.
				fill.geometry.deleteAttribute('position');
				fill.geometry.deleteAttribute('normal');
				fill.geometry.setIndex(null);
				fill.geometry.dispose();
			}
			release(opaque);
			// A batch first rendered in transparency may never register the opaque geometry.
			for (const attribute of [position, normal, index]) attribute.dispose();
			opaque.geometry.deleteAttribute('position');
			opaque.geometry.deleteAttribute('normal');
			opaque.geometry.setIndex(null);
			opaque.geometry.dispose();
		}
	};
}

export function packChunk(
	materials: Materials,
	group: Group,
	{
		inactiveRow = first,
		global = false,
		smooth = false
	}: { inactiveRow?: number; global?: boolean; smooth?: boolean } = {}
) {
	const fills: (FillBatch | undefined)[] = [];
	type Key = PartTemplate;
	const instances = [
		new Map<Key, ReturnType<typeof packInstances>>(),
		new Map<Key, ReturnType<typeof packInstances>>()
	];
	const strokes = new Map<StrokeKind, ReturnType<typeof strokeBatch>>();
	const sorted = new Map<BatchedPart, AlphaRange>();
	const ordered = new Map<FillBatch, ReturnType<typeof orderedFill>>();
	const order = new WeakMap<BatchedPart, number>();
	const box = new Box3();
	const scratch = new Box3();

	function releaseVeil(veil: Mesh) {
		veil.removeFromParent();
		veil.dispose();
	}

	function releaseRangeGeometry(geometry: BufferGeometry) {
		// The range borrows buffers. Only the tile's own geometry releases them.
		geometry.attributes = {};
		geometry.setIndex(null);
		geometry.dispose();
	}

	function releaseAlpha(part: BatchedPart, { body, veil }: AlphaRange) {
		if (veil) releaseVeil(veil);
		body.removeFromParent();
		body.dispose();
		releaseRangeGeometry(body.geometry);
		sorted.delete(part);
	}

	function replaceRanges(previous: FillBatch, fill: FillBatch) {
		ordered.get(previous)?.delete();
		ordered.delete(previous);
		for (const part of previous.ranges.keys()) {
			const alpha = sorted.get(part);
			if (!alpha) continue;
			const range = fill.ranges.get(part);
			if (!range) {
				releaseAlpha(part, alpha);
				continue;
			}
			const oldView = alpha.body.geometry;
			const view = rangeGeometry(fill.geometry, range);
			view.boundingSphere = alpha.sphere;
			alpha.body.geometry = view;
			if (alpha.veil) alpha.veil.geometry = view;
			releaseRangeGeometry(oldView);
		}
		releaseFillGeometry(previous);
	}

	function releaseFill(fill: FillBatch) {
		const { opaque, ranges } = fill;
		ordered.get(fill)?.delete();
		ordered.delete(fill);
		for (const part of ranges.keys()) {
			const alpha = sorted.get(part);
			if (alpha) releaseAlpha(part, alpha);
		}
		opaque.removeFromParent();
		opaque.dispose();
		releaseFillGeometry(fill);
	}

	function releaseStroke({ geometry, lines }: ReturnType<typeof strokeBatch>) {
		group.remove(...lines);
		for (const line of lines) line.dispose();
		geometry.dispose();
	}

	function updateFill(previous: FillBatch, parts: readonly BatchedPart[]) {
		const retained = new Set(parts);
		for (const [part, range] of previous.ranges) {
			if (retained.has(part)) continue;
			const alpha = sorted.get(part);
			if (alpha) releaseAlpha(part, alpha);
			releaseFillRange(previous, part, range);
		}
		for (const part of parts)
			if (!previous.ranges.has(part) && !writeFill(previous, part, true)) return false;
		previous.geometry.setDrawRange(first, previous.indices.end);
		return true;
	}

	function repackFills(layers: readonly BatchedPart[][]) {
		for (const [index, layer] of layers.entries()) {
			const previous = fills[index];
			if (!layer.length) {
				if (previous) releaseFill(previous);
				fills[index] = undefined;
				continue;
			}
			if (previous && updateFill(previous, layer)) continue;
			const fill = fillBatch(layer, materials, previous);
			fills[index] = fill;
			if (previous) replaceRanges(previous, fill);
			else group.add(fill.opaque);
		}
	}

	function updateStroke(previous: StrokeBatch, members: StrokeMember[]) {
		const retained = new Set(members.map(({ source }) => source));
		for (const [source, member] of previous.members)
			if (!retained.has(source)) releaseStrokeRange(previous, member, inactiveRow);
		for (const member of members)
			if (!previous.members.has(member.source) && !writeStroke(previous, member, true))
				return false;
		previous.geometry.instanceCount = previous.arena.end;
		return true;
	}

	function repackStrokes(members: Map<StrokeKind, StrokeMember[]>) {
		for (const [kind, previous] of strokes) {
			if (members.has(kind)) continue;
			releaseStroke(previous);
			strokes.delete(kind);
		}
		for (const [kind, parts] of members) {
			const previous = strokes.get(kind);
			if (previous && updateStroke(previous, parts)) continue;
			const stroke = strokeBatch(kind, parts, materials, previous);
			strokes.set(kind, stroke);
			if (previous) previous.geometry.dispose();
			else group.add(...stroke.lines);
		}
	}

	function refreshAlpha(
		{ opaque, geometry }: FillBatch,
		part: BatchedPart,
		range: Range,
		look: NonNullable<BatchedPart['look']>
	) {
		let alpha = sorted.get(part);
		if (look.opacity <= 0 || look.opacity >= 1) {
			if (alpha) releaseAlpha(part, alpha);
			return;
		}
		if (!alpha) {
			const view = rangeGeometry(geometry, range);
			const body = new Mesh(view, materials.alpha);
			body.renderOrder = opaque.renderOrder;
			const firstOrder = part.tieOrder ?? order.get(part) ?? body.id;
			order.set(part, firstOrder);
			rangeOrder.set(body, firstOrder);
			alpha = { body, sphere: new Sphere() };
			view.boundingSphere = alpha.sphere;
			group.add(body);
			sorted.set(part, alpha);
		}
		alpha.body.visible = true;
		alpha.body.material = look.glass ? materials.glass : materials.alpha;
		scratch.getBoundingSphere(alpha.sphere);
		if (look.veil && !alpha.veil) {
			alpha.veil = new Mesh(alpha.body.geometry, materials.veil);
			alpha.veil.renderOrder = defaults.stageVeilOrder;
			rangeOrder.set(alpha.veil, order.get(part) ?? alpha.veil.id);
			group.add(alpha.veil);
		} else if (!look.veil && alpha.veil) {
			releaseVeil(alpha.veil);
			alpha.veil = undefined;
		}
	}

	function orderedEntry(
		part: BatchedPart,
		range: FillRange,
		look: NonNullable<BatchedPart['look']>
	) {
		const alpha = sorted.get(part);
		if (alpha) releaseAlpha(part, alpha);
		if (look.opacity <= 0 || look.opacity >= 1) return;
		// Reserve a Three object ID so a later fallback still ties correctly against other meshes.
		const firstOrder = part.tieOrder ?? order.get(part) ?? new Object3D().id;
		order.set(part, firstOrder);
		return {
			range,
			sphere: scratch.getBoundingSphere(new Sphere()),
			veil: look.veil,
			depth: first,
			order: firstOrder
		};
	}

	function refreshFill(fill: FillBatch, compact: boolean) {
		const { opaque, ranges, sphere } = fill;
		const entries: OrderedRange[] = [];
		box.makeEmpty();
		for (const [part, range] of ranges) {
			const look = part.look;
			if (!look) continue;
			displayedBounds(part, scratch, look.scale, look.offset, look.planar);
			if (look.opacity >= 1) box.union(scratch);
			if (compact) {
				const entry = orderedEntry(part, range, look);
				if (entry) entries.push(entry);
			} else refreshAlpha(fill, part, range, look);
		}
		opaque.visible = !box.isEmpty();
		box.getBoundingSphere(sphere);
		refreshOrdered(fill, entries);
	}

	function refreshOrdered(fill: FillBatch, entries: OrderedRange[]) {
		let pass = ordered.get(fill);
		if (!entries.length) {
			pass?.hide();
			return;
		}
		if (!pass) {
			pass = orderedFill(fill, materials, group);
			ordered.set(fill, pass);
		}
		pass.refresh(entries);
	}

	function repackInstances(
		layer: BatchedPart[],
		batches: Map<Key, ReturnType<typeof packInstances>>
	) {
		const templates = new Map<Key, InstancePart[]>();
		for (const part of layer) {
			const key = part.template;
			const drawable = part.drawable;
			if (
				key === undefined ||
				drawable.finish === 'glass' ||
				drawable.opacity !== undefined ||
				(drawable.fillAlpha ?? 1) < 1
			)
				continue;
			const found = templates.get(key);
			// A defined key comes from the same retained part's template.
			const member = part as InstancePart;
			if (found) found.push(member);
			else templates.set(key, [member]);
		}
		const taken = new Set<BatchedPart>();
		for (const [key, batch] of batches) {
			const next = templates.get(key);
			if (next?.length === batch.parts.length && next.every((part, i) => part === batch.parts[i]))
				continue;
			batch.delete();
			batches.delete(key);
		}
		for (const [key, members] of templates) {
			if (members.length <= 1) continue;
			if (!batches.has(key)) batches.set(key, packInstances(members, materials, group, smooth));
			for (const part of members) taken.add(part);
		}
		return taken.size ? layer.filter((part) => !taken.has(part)) : layer;
	}

	return {
		/** Reuse GPU buffer capacity and write only added or vacated ranges. */
		repack(parts: Set<BatchedPart>) {
			const layers: BatchedPart[][] = [[], []];
			const members = new Map<StrokeKind, StrokeMember[]>();
			for (const part of parts) {
				if (part.arrays?.indices.length && global === !!part.globalFill)
					layers[part.drawable.strokeSegments ? 1 : 0].push(part);
				if (global) continue;
				for (const source of part.sources) {
					const group = members.get(source.kind) ?? [];
					group.push({ part, source });
					members.set(source.kind, group);
				}
			}
			repackFills(global ? layers : layers.map((layer, i) => repackInstances(layer, instances[i])));
			repackStrokes(members);
		},
		measureInstances() {
			let templates = 0;
			let count = 0;
			let bytes = 0;
			for (const batches of instances)
				for (const batch of batches.values()) {
					templates++;
					count += batch.parts.length;
					bytes += batch.bytes;
				}
			return { templates, count, bytes };
		},
		refresh(useOrdered = false) {
			for (const batches of instances) for (const batch of batches.values()) batch.refresh();
			for (const fill of fills) if (fill) refreshFill(fill, global && useOrdered);
			for (const stroke of strokes.values()) refreshStrokes(stroke, box, scratch);
		},
		delete() {
			for (const batches of instances) for (const batch of batches.values()) batch.delete();
			for (const fill of fills) if (fill) releaseFill(fill);
			for (const stroke of strokes.values()) releaseStroke(stroke);
		}
	};
}
