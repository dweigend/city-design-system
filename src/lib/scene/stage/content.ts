import {
	Box3,
	BufferGeometry,
	DoubleSide,
	Group,
	Mesh,
	MeshBasicMaterial,
	Object3D,
	Raycaster,
	Sphere,
	Vector3,
	Vector4
} from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Bounds3, Vec2, Vec3 } from '../../core/geometry';
import type { Drawable } from '../surface';
import {
	chunkKey,
	displayedBounds,
	displayedStrokeBounds,
	packChunk,
	type BatchedPart
} from './batch';
import { verticalTransform } from './dissection';
import type { strokeMaterials } from './edges';
import { sameTerrainWindow } from './field';
import { castHull, projectGround } from './ground';
import { individualMaterials } from './individual-materials';
import {
	canReplaceTerrain,
	createPartProjector,
	guardPartTransform,
	replaceTerrain,
	setPartWarp,
	styleIndividual,
	validateTerrainDrawables,
	type ProjectedPart
} from './part';
import { batchMaterials, createRows, type PartLook } from './rows';
import { readTerrainElevation } from './terrain';
import type { drawingPalette } from './tone';
import { timeLimit, visibleAt } from './time';
import { readPartWarp, terrainVertexSampler } from './warp';

export function hasSameGeometry(
	parts: readonly { drawable: Drawable }[],
	drawables: readonly Drawable[]
) {
	return (
		parts.length === drawables.length &&
		parts.every(({ drawable }, index) => sameGeometry(drawable, drawables[index]))
	);
}

function sameTerrainSamples(a: Drawable['terrainField'], b: Drawable['terrainField']) {
	if (a === b) return true;
	return Boolean(
		a?.displacement &&
		b?.displacement &&
		a.displacement.epoch === b.displacement.epoch &&
		a.samples === b.samples &&
		sameTerrainWindow(a, b)
	);
}

function fieldPoseChanged(previous: Drawable, next: Drawable) {
	return (
		previous.terrainField?.displacement?.blend !== next.terrainField?.displacement?.blend ||
		previous.heightScale !== next.heightScale
	);
}

function sameGeometry(a: Drawable, b: Drawable) {
	return (
		a === b ||
		(a.id === b.id &&
			a.shape === b.shape &&
			a.boundaryStroke === b.boundaryStroke &&
			a.creaseAngleRad === b.creaseAngleRad &&
			a.creaseGroups === b.creaseGroups &&
			a.strokeSegments === b.strokeSegments &&
			sameTerrainSamples(a.terrainField, b.terrainField) &&
			a.warp?.fill === b.warp?.fill &&
			a.warp?.stroke === b.warp?.stroke &&
			(a.finish === 'line') === (b.finish === 'line') &&
			(a.finish === 'terrain') === (b.finish === 'terrain') &&
			(a.finish === 'shadow') === (b.finish === 'shadow'))
	);
}

const ray = new Raycaster();
const origin = new Vector3();
const worldBounds = new Box3();
const meshBounds = new Box3();
const sphere = new Sphere();
const pickMaterial = new MeshBasicMaterial({ side: DoubleSide });

function terrainPickingProxy({ mesh, displaced }: NonNullable<ProjectedPart['fill']>) {
	const geometry = new BufferGeometry()
		.setAttribute('position', mesh.geometry.getAttribute('position'))
		.setIndex(mesh.geometry.getIndex());
	geometry.boundingBox = mesh.geometry.boundingBox?.clone() ?? null;
	geometry.boundingSphere = mesh.geometry.boundingSphere?.clone() ?? null;
	const copy = new Mesh(geometry, pickMaterial);
	mesh.updateWorldMatrix(true, false);
	copy.matrix.copy(mesh.matrixWorld);
	copy.matrixWorld.copy(mesh.matrixWorld);
	copy.matrixAutoUpdate = false;
	const amount = readPartWarp(mesh);
	if (displaced) copy.getVertexPosition = mesh.getVertexPosition.bind(mesh);
	else if (amount) {
		geometry.setAttribute('warpOffset', mesh.geometry.getAttribute('warpOffset'));
		copy.getVertexPosition = terrainVertexSampler(geometry, amount);
	}
	return copy;
}

interface CapturedTerrain {
	mesh: Mesh;
	readonly section?: Vector4;
}

interface CapturedTerrainAnchor extends CapturedTerrain {
	readonly source: Mesh;
	readonly displaced: boolean;
	readonly index: number;
	readonly amount: number;
	readonly offsets?: ArrayLike<number>;
}

function terrainIntersection(entries: readonly CapturedTerrain[], point: Vec3, direction: Vec3) {
	if (!entries.length) return undefined;
	const meshes = entries.map(({ mesh }) => mesh);
	const sections = new Map(entries.map(({ mesh, section }) => [mesh, section]));
	ray.set(origin.fromArray(point), new Vector3(...direction).normalize());
	worldBounds.makeEmpty();
	for (const mesh of meshes) {
		mesh.updateWorldMatrix(true, false);
		if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
		const bounds = mesh.geometry.boundingBox;
		if (bounds) worldBounds.union(meshBounds.copy(bounds).applyMatrix4(mesh.matrixWorld));
	}
	if (worldBounds.isEmpty()) return undefined;
	worldBounds.getBoundingSphere(sphere);
	ray.ray.origin.addScaledVector(
		ray.ray.direction,
		-(origin.distanceTo(sphere.center) + sphere.radius)
	);
	return ray.intersectObjects(meshes, false).find(({ object, point }) => {
		const plane = sections.get(object as Mesh);
		return !plane || point.x * plane.x + point.y * plane.y + point.z * plane.z + plane.w <= 0;
	});
}

function captureEntries(meshes: readonly Mesh[]): readonly CapturedTerrain[] {
	return meshes.map((mesh) => {
		const plane: unknown = mesh.userData.stageSection;
		return { mesh, section: plane instanceof Vector4 ? plane.clone() : undefined };
	});
}

function rayHitEntries(
	entries: readonly CapturedTerrain[],
	point: Vec3,
	direction: Vec3
): Vec3 | undefined {
	const hit = terrainIntersection(entries, point, direction);
	if (!hit) return;
	const { x, y, z } = hit.point;
	return [x, y, z];
}

/** The nearest point where a line through point meets one of the displayed meshes. */
export function rayHit(meshes: Mesh[], point: Vec3, direction: Vec3): Vec3 | undefined {
	return rayHitEntries(captureEntries(meshes), point, direction);
}

function toBounds(box: Box3): Bounds3 {
	return box.isEmpty()
		? {
				min: /* Exact arithmetic: empty content uses zero bounds at the origin. */ [0, 0, 0],
				max: /* Exact arithmetic: empty content uses zero bounds at the origin. */ [0, 0, 0]
			}
		: { min: box.min.toArray(), max: box.max.toArray() };
}

/** Detach in linear time. Group.clear spreads the whole child list into remove(). */
export function detachChildren(group: Group) {
	const children = group.children;
	group.children = [];
	for (const child of children) {
		child.parent = null;
		child.dispatchEvent({ type: 'removed' });
	}
}

type Chunk = {
	key: string;
	group: Group;
	members: Set<BatchedPart>;
	packed?: ReturnType<typeof packChunk>;
};
type Part = BatchedPart & { chunk?: Chunk; fillChunk?: Chunk };

const alphaKey = 'alpha';

function hasAuthoredAlpha({ finish, fillAlpha, opacity }: Drawable) {
	return finish === 'glass' || (fillAlpha ?? 1) < 1 || opacity !== undefined;
}

/** A color-only row update leaves mesh visibility, ordering and bounds alone. */
function updateBatchLook(part: Part, look: PartLook) {
	const { opacity, strokeOpacity, hidden, visible, veil, scale, offset, planar } = look;
	const glass = part.drawable.finish === 'glass';
	const previous = part.look;
	if (
		previous?.opacity === opacity &&
		previous.strokeOpacity === strokeOpacity &&
		previous.hidden === hidden &&
		previous.visible === visible &&
		previous.veil === veil &&
		previous.scale === scale &&
		previous.offset === offset &&
		previous.planar === planar &&
		previous.glass === glass
	)
		return false;
	part.look = { opacity, strokeOpacity, hidden, visible, veil, scale, offset, planar, glass };
	return true;
}

export type TerrainAnchor = Readonly<{
	index: number;
	position: Vec3;
	warp: Vec2;
	triangle?: readonly Vec3[];
}>;

function terrainAnchor(
	{ mesh, index, amount, offsets, displaced }: CapturedTerrainAnchor,
	hit: NonNullable<ReturnType<typeof terrainIntersection>>
): TerrainAnchor {
	const { face, barycoord } = hit;
	const local = mesh.worldToLocal(hit.point);
	let dx = 0;
	let dy = 0;
	const triangle: Vec3[] | undefined = displaced ? [] : undefined;
	if (face && barycoord && (offsets || triangle)) {
		const vertices = [face.a, face.b, face.c];
		const positions = mesh.geometry.getAttribute('position');
		for (const [i, weight] of barycoord.toArray().entries()) {
			const vertex = vertices[i];
			const offset = vertex * /* Exact arithmetic: two horizontal components. */ 2;
			if (offsets) {
				dx += weight * offsets[offset];
				dy += weight * offsets[offset + 1];
			}
			triangle?.push([positions.getX(vertex), positions.getY(vertex), weight]);
		}
	}
	return {
		index,
		position: [local.x - dx * amount, local.y - dy * amount, local.z],
		warp: [dx, dy],
		triangle
	};
}

export function displayTerrainAnchor(
	{ position: [x, y, z], warp: [dx, dy], triangle }: TerrainAnchor,
	drawable?: Drawable
): Vec3 {
	const amount = drawable?.warp?.amount ?? 0;
	const { scale, offset } = verticalTransform(drawable?.vertical);
	const field = drawable?.terrainField;
	const elevation =
		triangle && field?.displacement
			? triangle.reduce(
					(sum, [vx, vy, weight]) =>
						sum + weight * readTerrainElevation(field, vx, vy, drawable?.heightScale),
					0
				)
			: z;
	return [x + dx * amount, y + dy * amount, elevation * scale + offset];
}

export function createContent(
	strokes: ReturnType<typeof strokeMaterials>,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean
) {
	const group = new Group();
	const individuals = new Group();
	group.add(individuals);
	const rows = createRows();
	const inactiveRow = rows.allocate();
	const year = uniform(/* Exact arithmetic: default timeline origin. */ 0);
	let requestedYear = year.value;
	const materials = batchMaterials(rows, palette, strokes, landscape, year);
	const standalone = individualMaterials(strokes, landscape, year);
	const projectPart = createPartProjector(standalone, palette, landscape);
	const chunks = new Map<string, Chunk>();
	const repack = new Set<string>();
	const restyle = new Set<Part>();
	const terrain = new Set<Part>();
	const individualParts = new Set<Part>();
	const sortableOutsideArena = new Set<Part>();
	let useOrdered = true;
	let parts: Part[] = [];
	let ground: ReturnType<typeof projectGround> | undefined;
	const box = new Box3();
	const groundBounds = new Box3();
	const footprint = new Box3();
	const scratch = new Box3();
	let frameBounds = toBounds(box);
	let clippingBounds = frameBounds;
	let boundsDirty = true;
	let groundDirty = false;
	let timedCasting = false;
	let chunkBuilds = 0;
	let activeCapture: CapturedTerrainAnchor[] = [];

	function detachCapturedTerrain(fill: ProjectedPart['fill']) {
		if (!fill || fill.displaced) return;
		// An unwarped terrain replacement may write into the shared vertex and index arrays.
		const entry = activeCapture.find(({ source }) => source === fill.mesh);
		if (entry) entry.mesh.geometry = entry.mesh.geometry.clone();
	}

	function removeGround() {
		if (!ground) return;
		group.remove(ground.shadow, ground.outline);
		ground.shadow.dispose();
		ground.outline.dispose();
		ground.shadow.geometry.dispose();
		ground.shadow.material.dispose();
		ground.outline.geometry.dispose();
		ground = undefined;
	}

	type CastSource = Readonly<{ positions: ArrayLike<number>; version: number }>;
	const castHulls = new WeakMap<
		ArrayLike<number>,
		Readonly<{ version: number; hull: ReturnType<typeof castHull> }>
	>();
	let castParts: readonly CastSource[] = [];
	let castPolygons: readonly ReturnType<typeof castHull>[] = [];

	/** The positions a part casts from, with the version of an attribute updated in place. */
	function readCastSource(part: Part): CastSource | undefined {
		if (part.castPositions)
			return {
				positions: part.castPositions,
				version: /* Exact arithmetic: plain arrays never change in place. */ 0
			};
		if (part.fill?.displaced)
			return {
				positions: part.fill.displaced.castPositions,
				version: /* Exact arithmetic: new arrays have no in-place revision. */ 0
			};
		const attribute = part.fill?.mesh.geometry.getAttribute('position');
		if (!attribute) return undefined;
		const version = 'version' in attribute ? attribute.version : attribute.data.version;
		return { positions: attribute.array, version };
	}

	/** The cast outline of each part's positions, kept while the positions stay the same. A
	 * terrain replaced in place keeps its array but bumps its version, which recasts it. */
	function refreshCastHulls(casting: readonly Part[]) {
		const sources = casting.flatMap((part) => {
			const source = readCastSource(part);
			return source ? [source] : [];
		});
		const same =
			sources.length === castParts.length &&
			sources.every(
				(source, i) =>
					source.positions === castParts[i].positions && source.version === castParts[i].version
			);
		if (same) return false;
		castParts = sources;
		castPolygons = sources.map(({ positions, version }) => {
			const cached = castHulls.get(positions);
			if (cached?.version === version) return cached.hull;
			const hull = castHull(positions);
			castHulls.set(positions, { version, hull });
			return hull;
		});
		return true;
	}

	function readCastingParts() {
		box.makeEmpty();
		const casting: Part[] = [];
		timedCasting = false;
		for (const part of parts) {
			if (part.bounds.isEmpty()) continue;
			box.union(part.bounds);
			const { time } = part.drawable;
			timedCasting ||= time !== undefined;
			if (!time || visibleAt(time, year.value)) casting.push(part);
		}
		return casting;
	}

	function fitGround() {
		groundDirty = false;
		const casting = readCastingParts();
		const nextBox = new Box3();
		const nextFootprint = new Box3();
		for (const part of casting) nextBox.union(part.bounds);
		for (const part of casting) {
			if (part.bounds.min.z === nextBox.min.z) nextFootprint.union(part.bounds);
		}
		const castChanged = refreshCastHulls(casting);
		if (!castChanged && groundBounds.equals(nextBox) && footprint.equals(nextFootprint)) return;
		groundBounds.copy(nextBox);
		footprint.copy(nextFootprint);
		if (footprint.isEmpty()) {
			removeGround();
			return;
		}
		const bounds = toBounds(groundBounds);
		const base = toBounds(footprint);
		if (ground) {
			ground.update(bounds, base, castPolygons);
			return;
		}
		ground = projectGround(bounds, base, strokes.ground, castPolygons);
		ground.outline.visible = !landscape;
		group.add(ground.shadow, ground.outline);
	}

	function updateTerrainPose(part: Part, previous: Drawable) {
		const { drawable, fill } = part;
		const warpChanged = previous.warp?.amount !== drawable.warp?.amount;
		const displaced = fill?.displaced;
		const fieldChanged = displaced && fieldPoseChanged(previous, drawable);
		if (!warpChanged && !fieldChanged) return false;
		const updatedWarp = warpChanged && setPartWarp(part);
		if (fieldChanged && !updatedWarp) displaced.update(drawable, part.bounds);
		boundsDirty = true;
		return Boolean(displaced);
	}

	function assign(part: Part, drawable: Drawable) {
		const previous = part.drawable;
		if (previous === drawable) return;
		drawable = guardPartTransform(drawable, previous.vertical);
		part.drawable = drawable;
		const fieldChanged = updateTerrainPose(part, previous);
		groundDirty ||= previous.time !== drawable.time || fieldChanged;
		if (previous.visible !== drawable.visible || previous.vertical !== drawable.vertical)
			boundsDirty = true;
		restyle.add(part);
	}

	function joinChunk(key: string, part: Part) {
		const chunk = chunks.get(key) ?? { key, group: new Group(), members: new Set<BatchedPart>() };
		chunk.members.add(part);
		chunks.set(key, chunk);
		repack.add(key);
		return chunk;
	}

	function routePart(part: Part) {
		const { drawable } = part;
		const hasFill = !!part.arrays?.indices.length;
		if (hasFill || part.sources.length) {
			part.row = rows.allocate();
			part.globalFill = landscape && hasFill && hasAuthoredAlpha(drawable);
			if (part.globalFill) part.fillChunk = joinChunk(alphaKey, part);
			if (!part.globalFill || part.sources.length) part.chunk = joinChunk(chunkKey(part), part);
		}
	}

	function attach(projected: ProjectedPart) {
		const part: Part = {
			...projected,
			row: /* Exact arithmetic: an unallocated row is outside the nonnegative index range. */ -1
		};
		setPartWarp(part);
		if (part.fill) {
			individuals.add(part.fill.mesh);
			individualParts.add(part);
		}
		for (const { line } of part.individual) individuals.add(line);
		if (part.drawable.finish === 'terrain') terrain.add(part);
		routePart(part);
		restyle.add(part);
		return part;
	}

	function disposeProjected({ fill, individual }: Pick<ProjectedPart, 'fill' | 'individual'>) {
		if (fill) {
			fill.mesh.removeFromParent();
			fill.veil?.removeFromParent();
			fill.veil?.dispose();
			fill.mesh.dispose();
			fill.mesh.geometry.dispose();
			fill.mesh.material.dispose();
			fill.depth?.dispose();
			fill.drawing.atlas?.dispose();
		}
		const geometry = new Set(individual.map(({ line }) => line.geometry));
		for (const { line } of individual) {
			line.removeFromParent();
			line.dispose();
		}
		for (const item of geometry) item.dispose();
	}

	function leaveChunks(part: Part) {
		for (const chunk of [part.chunk, part.fillChunk]) {
			if (!chunk) continue;
			chunk.members.delete(part);
			repack.add(chunk.key);
		}
		if (part.chunk || part.fillChunk) rows.release(part.row);
	}

	function remove(part: Part) {
		restyle.delete(part);
		terrain.delete(part);
		individualParts.delete(part);
		sortableOutsideArena.delete(part);
		leaveChunks(part);
		disposeProjected(part);
	}

	function liveDisplacedShapes() {
		const shapes = new Set<Drawable['shape']>();
		for (const { fill, drawable } of terrain) if (fill?.displaced) shapes.add(drawable.shape);
		return shapes;
	}

	function refreshBounds() {
		if (!boundsDirty) return;
		boundsDirty = false;
		const visible = new Box3();
		const clipped = new Box3();
		for (const part of parts) {
			const { drawable, bounds } = part;
			if (drawable.visible === false) continue;
			if (!bounds.isEmpty()) visible.union(bounds);
			const { scale, offset, planar } = verticalTransform(drawable.vertical);
			clipped.union(displayedBounds(part, scratch, scale, offset, planar));
			for (const source of part.sources)
				clipped.union(displayedStrokeBounds(source, scratch, scale, offset, planar));
		}
		frameBounds = toBounds(visible.isEmpty() ? box : visible);
		clippingBounds =
			clipped.equals(visible) && !visible.isEmpty() ? frameBounds : toBounds(clipped);
	}

	function unpack(chunk: Chunk) {
		chunk.group.removeFromParent();
		detachChildren(chunk.group);
		chunk.packed?.delete();
	}

	function terrainMeshes(at = year.value) {
		return [...terrain].flatMap(({ fill, drawable }) =>
			fill?.mesh.visible && visibleAt(drawable.time, at) ? [fill.mesh] : []
		);
	}

	function captureGround(at = year.value) {
		const partIndex = new Map<Part, number>();
		for (let index = 0; index < parts.length; index++) partIndex.set(parts[index], index);
		const entries: CapturedTerrainAnchor[] = [];
		for (const part of terrain) {
			const index = partIndex.get(part);
			const { fill, drawable } = part;
			if (index === undefined || !fill?.mesh.visible || !visibleAt(drawable.time, at)) continue;
			const { mesh, section, warp, displaced } = fill;
			entries.push({
				mesh: terrainPickingProxy(fill),
				source: mesh,
				section: section.clone(),
				index,
				amount: readPartWarp(mesh),
				offsets: warp?.offsets,
				displaced: !!displaced
			});
		}
		activeCapture = entries;
		return {
			hit: (point: Vec3, direction: Vec3) => rayHitEntries(entries, point, direction),
			locateGround(point: Vec3, direction: Vec3) {
				const hit = terrainIntersection(entries, point, direction);
				if (!hit) return;
				const entry = entries.find(({ mesh }) => mesh === hit.object);
				if (entry) return terrainAnchor(entry, hit);
			}
		};
	}

	return {
		group,
		setYear(value = /* Exact arithmetic: default timeline origin. */ 0) {
			const next = Math.fround(value);
			if (!(next >= -timeLimit && next < timeLimit))
				throw new RangeError('Stage year is outside the supported timeline');
			if (next === requestedYear) return false;
			requestedYear = next;
			return true;
		},
		prepareYear() {
			if (year.value !== requestedYear) {
				year.value = requestedYear;
				if (timedCasting) fitGround();
			}
			return year.value;
		},
		get parts() {
			return parts;
		},
		get ground() {
			return ground;
		},
		measureInstances() {
			let templates = 0;
			let count = 0;
			let bytes = 0;
			for (const { packed } of chunks.values()) {
				const measurement = packed?.measureInstances();
				if (!measurement) continue;
				templates += measurement.templates;
				count += measurement.count;
				bytes += measurement.bytes;
			}
			return { templates, count, bytes };
		},
		get chunkBuilds() {
			return chunkBuilds;
		},
		get materialCount() {
			return (
				materials.count +
				strokes.materials.size +
				Number(!!ground) +
				individualParts.size +
				standalone.count
			);
		},
		get clippingBounds(): Bounds3 {
			refreshBounds();
			return clippingBounds;
		},
		get bounds(): Bounds3 {
			refreshBounds();
			return frameBounds;
		},
		/** The displayed terrain point on a view ray through point, if any. */
		hit: (point: Vec3, direction: Vec3, at?: number) => rayHit(terrainMeshes(at), point, direction),
		/** Captures the submitted terrain for both picking and navigation. */
		captureGround,
		style(drawables: readonly Drawable[]) {
			if (!hasSameGeometry(parts, drawables))
				throw new Error('Presentation must retain drawable geometry');
			for (let i = 0; i < parts.length; i++) assign(parts[i], drawables[i]);
			if (groundDirty) fitGround();
		},
		show(drawables: readonly Drawable[]) {
			validateTerrainDrawables(drawables, liveDisplacedShapes());
			let first = 0;
			let oldEnd = parts.length;
			let newEnd = drawables.length;
			while (
				first < oldEnd &&
				first < newEnd &&
				sameGeometry(parts[first].drawable, drawables[first])
			)
				first++;
			if (first === oldEnd && first === newEnd) {
				for (let i = 0; i < first; i++) assign(parts[i], drawables[i]);
				if (groundDirty) fitGround();
				return 0;
			}
			while (
				oldEnd > first &&
				newEnd > first &&
				sameGeometry(parts[oldEnd - 1].drawable, drawables[newEnd - 1])
			) {
				oldEnd--;
				newEnd--;
			}

			const available = new Map<string, Part[]>();
			for (let i = first; i < oldEnd; i++) {
				const part = parts[i];
				const matches = available.get(part.drawable.id);
				if (matches) matches.push(part);
				else available.set(part.drawable.id, [part]);
			}

			const planned: (
				| { kind: 'reuse'; part: Part; drawable: Drawable }
				| { kind: 'replace'; part: Part; drawable: Drawable }
				| { kind: 'add'; projected: ProjectedPart }
			)[] = [];
			try {
				for (let i = first; i < newEnd; i++) {
					const drawable = drawables[i];
					const matches = available.get(drawable.id);
					const index = matches?.findIndex((part) => sameGeometry(part.drawable, drawable)) ?? -1;
					if (matches && index >= 0) {
						const [part] = matches.splice(index, 1);
						planned.push({ kind: 'reuse', part, drawable });
					} else if (
						(landscape || matches?.[0]?.fill?.displaced) &&
						matches?.length === /* Exact arithmetic: a unique match is unambiguous. */ 1 &&
						canReplaceTerrain(matches[0], drawable)
					) {
						const [part] = matches;
						available.delete(drawable.id);
						planned.push({ kind: 'replace', part, drawable });
					} else {
						planned.push({
							kind: 'add',
							projected: projectPart(drawable)
						});
					}
				}
			} catch (error) {
				for (const step of planned) if (step.kind === 'add') disposeProjected(step.projected);
				throw error;
			}

			let builds = 0;
			let groundChanged = false;
			let boundsChanged = false;
			const next = parts.slice(0, first);
			for (let i = 0; i < first; i++) assign(parts[i], drawables[i]);
			for (const step of planned) {
				if (step.kind === 'reuse') {
					assign(step.part, step.drawable);
					next.push(step.part);
				} else if (step.kind === 'replace') {
					detachCapturedTerrain(step.part.fill);
					replaceTerrain(step.part, step.drawable);
					assign(step.part, step.drawable);
					next.push(step.part);
					groundChanged = true;
					boundsChanged = true;
					builds += Number(!step.part.fill?.displaced);
				} else {
					const part = attach(step.projected);
					next.push(part);
					groundChanged ||= !part.bounds.isEmpty();
					boundsChanged ||=
						!part.bounds.isEmpty() || part.individual.length > 0 || part.sources.length > 0;
					builds++;
				}
			}
			for (let i = oldEnd, j = newEnd; i < parts.length; i++, j++) {
				assign(parts[i], drawables[j]);
				next.push(parts[i]);
			}
			for (const matches of available.values())
				for (const part of matches) {
					groundChanged ||= !part.bounds.isEmpty();
					boundsChanged ||=
						!part.bounds.isEmpty() || part.individual.length > 0 || part.sources.length > 0;
					remove(part);
				}
			parts = next;
			if (groundChanged || groundDirty) fitGround();
			if (groundChanged || boundsChanged) boundsDirty = true;
			return builds;
		},
		update(read: (drawable: Drawable, hasFill: boolean) => PartLook, all: boolean) {
			if (!all && !restyle.size && !repack.size && useOrdered === (sortableOutsideArena.size === 0))
				return;
			if (all) {
				materials.outer.color.copy(strokes.outer.color);
				materials.crease.color.copy(strokes.crease.color);
			}
			const refresh = new Set<Chunk>();
			const newlyTranslucent = new Set<Part>();
			for (const part of all ? parts : restyle) {
				const look = read(part.drawable, part.bounds.isEmpty() === false);
				if (part.chunk || part.fillChunk) {
					if (updateBatchLook(part, look)) {
						if (part.chunk) refresh.add(part.chunk);
						if (part.fillChunk) refresh.add(part.fillChunk);
					}
					rows.write(part.row, part.drawable, look);
				}
				if (part.fill) styleIndividual(part, look, standalone, landscape);
				if (
					part.tieOrder === undefined &&
					look.opacity > 0 &&
					look.opacity < 1 &&
					part.arrays?.indices.length
				)
					newlyTranslucent.add(part);
				// Standalone alpha and normally opaque fills may use the same pass order.
				// Keep their original interleaving whenever they coexist with the arena.
				if (
					!part.globalFill &&
					look.opacity > 0 &&
					look.opacity < 1 &&
					(part.fill || part.arrays?.indices.length)
				)
					sortableOutsideArena.add(part);
				else sortableOutsideArena.delete(part);
			}
			// Reserve Three IDs on first translucency in part order, even across coalesced restyles.
			if (newlyTranslucent.size)
				for (const part of parts) if (newlyTranslucent.has(part)) part.tieOrder = new Object3D().id;
			restyle.clear();
			for (const key of repack) {
				const chunk = chunks.get(key);
				if (!chunk) continue;
				if (chunk.members.size) {
					if (!chunk.packed) {
						chunk.packed = packChunk(materials, chunk.group, {
							inactiveRow,
							global: key === alphaKey,
							smooth: landscape
						});
						group.add(chunk.group);
					}
					chunk.packed.repack(chunk.members);
					refresh.add(chunk);
				} else {
					unpack(chunk);
					chunks.delete(key);
					refresh.delete(chunk);
				}
				chunkBuilds++;
			}
			repack.clear();
			const ordered = sortableOutsideArena.size === 0;
			if (ordered !== useOrdered) {
				useOrdered = ordered;
				const alpha = chunks.get(alphaKey);
				if (alpha) refresh.add(alpha);
			}
			for (const chunk of refresh) chunk.packed?.refresh(ordered);
			rows.flush();
		},
		delete() {
			activeCapture = [];
			removeGround();
			detachChildren(individuals);
			for (const part of individualParts) remove(part);
			for (const chunk of chunks.values()) unpack(chunk);
			detachChildren(group);
			materials.delete();
			standalone.delete();
			rows.delete();
			chunks.clear();
			terrain.clear();
			sortableOutsideArena.clear();
			restyle.clear();
			repack.clear();
			parts = [];
		}
	};
}
