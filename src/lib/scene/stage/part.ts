import { timeBounds } from './time';
import { defaults } from '../../../config/stage';
import {
	Box3,
	BufferAttribute,
	BufferGeometry,
	CustomBlending,
	Float32BufferAttribute,
	Mesh,
	MinEquation,
	NormalBlending,
	OneFactor,
	type MeshBasicNodeMaterial,
	Vector2,
	Vector4
} from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import type { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Drawable } from '../surface';
import { createDrawMesh, type DrawMesh } from '../../core/mesh';
import type { Vec3 } from '../../core/geometry';
import { hasMeshBuffers, readPackedMesh, type Shape } from '../../core/object';
import { hasPlanarTransform, individualSectionMask, sectionPlane } from './dissection';
import { sameTerrainWindow } from './field';
import { boundaries, creases, lineGeometry, type Edges } from './edges';
import { shapeArrays } from '../surface';
import type { individualMaterials } from './individual-materials';
import { fillMaterial } from './material';
import type { PartLook } from './rows';
import { levels, type drawingPalette } from './tone';
import { displaceTerrain } from './terrain';
import {
	fillWarpNormals,
	readPartWarp,
	strokeWarpAttributes,
	warpBounds,
	warpedPosition
} from './warp';

type IndividualMaterials = ReturnType<typeof individualMaterials>;

function projectArrays(shape: Shape) {
	return (shape.kind === 'mesh' && readPackedMesh(shape)) || shapeArrays(shape);
}

type ProjectedArrays = ReturnType<typeof projectArrays>;
const noNormals = new Float32Array(/* Exact arithmetic: explicit lines have no normal data. */ 0);

type StrokeSpec = { kind: 'edge' | 'grid' | 'rim' | 'explicit'; edges: Edges };
export type StrokeSource = StrokeSpec & { bounds: Box3 };

export function renderOrder(drawable: Drawable) {
	if (drawable.finish === 'shadow') return 1;
	return drawable.strokeSegments ? defaults.stageExplicitFillOrder : 0;
}

function partsEdges(drawable: Drawable, { positions, indices }: ProjectedArrays) {
	const vertices = drawable.warp ? [] : undefined;
	const faces = drawable.warp ? { fronts: [], backs: [] } : undefined;
	return creases(
		positions,
		indices,
		drawable.creaseAngleRad,
		vertices,
		faces,
		drawable.creaseGroups
	);
}

function strokeSources(
	drawable: Drawable,
	arrays: ProjectedArrays,
	landscape: boolean
): StrokeSpec[] {
	if (drawable.strokeSegments)
		return [
			{
				kind: 'explicit',
				edges: {
					segments: new Float32Array(drawable.strokeSegments),
					fronts: noNormals,
					backs: noNormals
				}
			}
		];
	if (landscape && drawable.finish === 'line') return landscapeEdges(drawable, arrays);
	if (!landscape || drawable.creaseAngleRad !== undefined)
		return [{ kind: 'edge', edges: partsEdges(drawable, arrays) }];
	return landscapeEdges(drawable, arrays);
}

function landscapeEdges(drawable: Drawable, { positions, indices }: ProjectedArrays): StrokeSpec[] {
	if (drawable.finish === 'line')
		return [
			{ kind: 'grid', edges: boundaries(positions, indices, true, drawable.warp ? [] : undefined) },
			{ kind: 'rim', edges: boundaries(positions, indices, false, drawable.warp ? [] : undefined) }
		];
	if (!drawable.boundaryStroke) return [];
	return [
		{ kind: 'edge', edges: boundaries(positions, indices, false, drawable.warp ? [] : undefined) }
	];
}

/** The interleaved XYZ endpoints owned by r187 LineSegmentsGeometry. */
export function segmentData(geometry: LineSegmentsGeometry) {
	const attribute = geometry.getAttribute('instanceStart');
	if ('data' in attribute) return attribute.data;
	throw new Error('Expected interleaved line endpoints');
}

// Three reserves the largest uint16 value as the primitive restart index.
const firstUint32Index = /* Exact arithmetic: reserved maximum uint16 index. */ 0xffff;

function plainGeometry(arrays: ProjectedArrays, smooth: boolean, planar = false) {
	const indexed = new BufferGeometry()
		.setAttribute(
			'position',
			new Float32BufferAttribute(
				arrays.positions,
				/* Exact arithmetic: XYZ components per vertex. */ 3
			)
		)
		.setIndex(
			new BufferAttribute(
				arrays.indices.some((value) => value >= firstUint32Index)
					? new Uint32Array(arrays.indices)
					: new Uint16Array(arrays.indices),
				/* Exact arithmetic: one scalar per vertex index. */ 1
			)
		);
	const fill = smooth ? indexed : indexed.toNonIndexed();
	if (planar) {
		const positions = fill.getAttribute('position');
		const normals = new Float32BufferAttribute(
			new Float32Array(positions.array.length),
			positions.itemSize
		);
		for (let i = 0; i < positions.count; i++) {
			positions.setZ(i, /* Exact arithmetic: elevation comes from the field. */ 0);
			normals.setZ(i, /* Exact arithmetic: unit normal of the XY plane. */ 1);
		}
		fill.setAttribute('normal', normals);
	} else {
		fill.computeVertexNormals();
	}
	fill.computeBoundingBox();
	return fill;
}

function canReplaceTerrainBase(part: ProjectedPart, drawable: Drawable) {
	return Boolean(
		part.fill?.drawing.atlas &&
		drawable.finish === 'terrain' &&
		part.drawable.finish === 'terrain' &&
		drawable.creaseAngleRad === undefined &&
		!drawable.strokeSegments &&
		!drawable.boundaryStroke &&
		!part.sources.length &&
		!part.individual.length
	);
}

function canReplaceDisplaced(
	part: ProjectedPart,
	drawable: Drawable,
	field: NonNullable<Drawable['terrainField']>,
	oldField: NonNullable<Drawable['terrainField']>
) {
	return Boolean(
		field.displacement &&
		Boolean(field.displacement.epoch) === Boolean(oldField.displacement?.epoch) &&
		drawable.shape === part.drawable.shape &&
		drawable.warp?.fill === part.drawable.warp?.fill
	);
}

function matchedTerrainFields(part: ProjectedPart, drawable: Drawable) {
	const fill = part.fill;
	const atlas = fill?.drawing.atlas;
	const field = drawable.terrainField;
	const oldField = part.drawable.terrainField;
	if (!fill || !atlas || !field || !oldField || !sameTerrainWindow(field, oldField))
		return undefined;
	return { fill, atlas, field, oldField };
}

function replaceableTerrain(part: ProjectedPart, drawable: Drawable) {
	if (!canReplaceTerrainBase(part, drawable)) return undefined;
	const match = matchedTerrainFields(part, drawable);
	if (!match) return undefined;
	if (match.fill.displaced) {
		return canReplaceDisplaced(part, drawable, match.field, match.oldField) ? match : undefined;
	}
	return match.field.displacement || match.fill.warp || drawable.warp ? undefined : match;
}

/** Reports whether a standalone terrain part can update in place for the next drawable. */
export function canReplaceTerrain(part: ProjectedPart, drawable: Drawable) {
	return replaceableTerrain(part, drawable) !== undefined;
}

/** Reuses the standalone terrain mesh and field texture when the raster window is unchanged. */
export function replaceTerrain(part: ProjectedPart, drawable: Drawable) {
	const match = replaceableTerrain(part, drawable);
	if (!match) return false;
	const { fill, atlas, field, oldField } = match;
	if (fill.displaced && field.displacement) {
		atlas.update(field.samples, field.displacement.epoch);
		fill.displaced.update(drawable, part.bounds);
		return true;
	}

	const arrays = projectArrays(drawable.shape);
	const geometry = fill.mesh.geometry;
	const position = geometry.getAttribute('position');
	const index = geometry.getIndex();
	if (
		index &&
		position.array.length === arrays.positions.length &&
		index.array.length === arrays.indices.length &&
		(index.array instanceof Uint32Array ||
			!arrays.indices.some((value) => value >= firstUint32Index))
	) {
		position.array.set(arrays.positions);
		index.array.set(arrays.indices);
		position.needsUpdate = index.needsUpdate = true;
		geometry.computeVertexNormals();
		geometry.computeBoundingBox();
		if (geometry.boundingSphere) geometry.computeBoundingSphere();
	} else {
		const next = plainGeometry(arrays, true);
		fill.mesh.geometry = next;
		if (fill.veil) fill.veil.geometry = next;
		geometry.dispose();
	}
	part.bounds.setFromArray(arrays.positions);
	if (field !== oldField) atlas.update(field.samples);
	return true;
}

function separateFill(
	drawable: Drawable,
	arrays: ProjectedArrays,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean,
	vertex: IndividualMaterials['vertex'],
	bounds: Box3
) {
	const planar = drawable.finish === 'terrain' && drawable.terrainField?.displacement !== undefined;
	const indexed = landscape || planar;
	const fill = plainGeometry(arrays, indexed, planar);
	const warp = drawable.warp && prepareFillWarp(fill, drawable.warp.fill, arrays, indexed);
	const normal = warp && individualFillNormal(drawable.finish, fill, warp.offsets);
	const drawing = fillMaterial(palette, drawable.terrainField, normal);
	const mesh = new Mesh(fill, drawing.material);
	const section = new Vector4(...sectionPlane(drawable.section));
	mesh.userData.stageSection = section;
	const time = new Vector2(...timeBounds(drawable.time));
	mesh.userData.stageTime = time;
	drawing.material.vertexNode = vertex;
	drawing.material.maskNode = individualSectionMask();
	mesh.renderOrder = renderOrder(drawable);
	const displaced = terrainMaterial(drawable.finish, mesh, drawing.atlas, planar, warp?.offsets);
	displaced?.update(drawable, bounds);
	return {
		mesh,
		drawing,
		section,
		time,
		warp,
		displaced,
		veil: undefined as Mesh<BufferGeometry, MeshBasicNodeMaterial> | undefined,
		depth: undefined as MeshBasicNodeMaterial | undefined
	};
}

function individualFillNormal(
	finish: Drawable['finish'],
	geometry: BufferGeometry,
	offsets: ArrayLike<number>
) {
	if (finish === 'shadow' || finish === 'line' || finish === 'terrain') return undefined;
	return fillWarpNormals(geometry, offsets);
}

function terrainMaterial(
	finish: Drawable['finish'],
	mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>,
	atlas: ReturnType<typeof fillMaterial>['atlas'],
	planar: boolean,
	offsets: ArrayLike<number> | undefined
) {
	if (planar && atlas) return displaceTerrain(mesh, atlas, offsets !== undefined);
	if (atlas) mesh.onBeforeRender = (renderer) => atlas.flush(renderer);
	if (offsets) applyFillWarp(mesh, offsets, finish === 'terrain');
}

function applyFillWarp(
	mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>,
	offsets: ArrayLike<number>,
	terrain: boolean
) {
	mesh.material.positionNode = warpedPosition();
	if (!terrain) return;
	// Mesh.raycast reads these positions on demand against the displayed bounds.
	const basePosition = mesh.getVertexPosition.bind(mesh);
	mesh.getVertexPosition = (index, point) => {
		basePosition(index, point);
		const amount = readPartWarp(mesh);
		point.x = Math.fround(point.x + offsets[2 * index] * amount);
		point.y = Math.fround(point.y + offsets[2 * index + 1] * amount);
		return point;
	};
}

function prepareFillWarp(
	geometry: BufferGeometry,
	fill: readonly number[],
	arrays: ProjectedArrays,
	landscape: boolean
) {
	const offsets = new Float32BufferAttribute(
		landscape ? fill : Array.from(arrays.indices).flatMap((i) => [fill[2 * i], fill[2 * i + 1]]),
		/* Exact arithmetic: two horizontal components. */ 2
	);
	geometry.setAttribute('warpOffset', offsets);
	return {
		offsets: offsets.array,
		updateBounds: warpBounds(geometry, geometry.getAttribute('position').array, offsets.array)
	};
}

function separateStrokes(
	sources: StrokeSpec[],
	materials: IndividualMaterials,
	warp: NonNullable<Drawable['warp']>,
	positions: ArrayLike<number>,
	section: Vector4,
	time: Vector2
) {
	return sources.flatMap(({ kind, edges }) => {
		const geometry = lineGeometry({ segments: edges.segments, fronts: [], backs: [] });
		const explicit = kind === 'explicit';
		const offsets = explicit
			? warp.stroke
			: edges.vertices?.flatMap((i) => [warp.fill[2 * i], warp.fill[2 * i + 1]]);
		const packed = new Float32Array(offsets ?? []);
		strokeWarpAttributes(geometry, edges, positions, warp.fill, packed, kind === 'edge');
		const updateBounds = offsets && warpBounds(geometry, segmentData(geometry).array, packed);
		const painters = {
			explicit: [materials.front, materials.back],
			edge: [materials.crease, materials.outer],
			grid: [materials.grid],
			rim: [materials.gridBoundary]
		}[kind];
		return painters.map((material, index) => {
			const line = new LineSegments2(geometry, material);
			line.userData.stageSection = section;
			line.userData.stageTime = time;
			const ink = new Vector4();
			line.userData.stageStroke = ink;
			line.renderOrder = explicit
				? defaults.stageExplicitStrokeOrder
				: defaults.stageDerivedStrokeBaseOrder + index;
			return {
				line,
				ink,
				explicit,
				updateBounds: index === 0 ? updateBounds : undefined,
				hidden: explicit && index === 1
			};
		});
	});
}

function needsIndividualFill({ finish, warp, terrainField }: Drawable) {
	return (
		finish === 'terrain' || finish === 'shadow' || warp !== undefined || terrainField !== undefined
	);
}

/** XY transforms apply to batched fills and strokes. Standalone fills (including terrain,
 * shadows and warped fills) keep their previous pose so clipping and picking match the mesh. */
export function guardPartTransform(drawable: Drawable, previous?: Drawable['vertical']): Drawable {
	return hasPlanarTransform(drawable.vertical) && needsIndividualFill(drawable)
		? { ...drawable, vertical: previous }
		: drawable;
}

const fieldChannels = /* Exact arithmetic: RGBA channels per terrain texel. */ 4;

function assertValidMeshIndices(positions: readonly number[], indices: readonly number[]) {
	const vertexCount = Math.floor(
		positions.length / /* Exact arithmetic: XYZ components per vertex. */ 3
	);
	for (const index of indices) {
		if (!Number.isInteger(index) || index < 0 || index >= vertexCount)
			throw new RangeError('Field displacement mesh index is out of range');
	}
}

function validateTerrainField(field: NonNullable<Drawable['terrainField']>) {
	const expected = field.columns * field.rows * fieldChannels;
	if (field.samples.length !== expected)
		throw new RangeError('Terrain field sample count does not match its window');
	if (field.displacement?.epoch && field.displacement.epoch.length !== expected)
		throw new RangeError('Terrain epoch sample count does not match its window');
}

function usesTerrainDisplacement(drawable: Drawable, checkIndices = true) {
	if (drawable.finish !== 'terrain' || !drawable.terrainField?.displacement) return false;
	if (
		drawable.shape.kind !== 'mesh' ||
		drawable.strokeSegments ||
		drawable.boundaryStroke ||
		drawable.creaseAngleRad !== undefined
	)
		throw new RangeError(
			'Field displacement requires an indexed terrain mesh without separate strokes'
		);
	if (checkIndices) assertValidMeshIndices(drawable.shape.positions, drawable.shape.indices);
	return true;
}

/** Rejects invalid terrain fields and displacement meshes before mutating the stage scene. */
export function validateTerrainDrawables(
	drawables: readonly Drawable[],
	liveDisplacedShapes: ReadonlySet<Drawable['shape']>
) {
	for (const drawable of drawables) {
		if (drawable.terrainField) validateTerrainField(drawable.terrainField);
		usesTerrainDisplacement(drawable, !liveDisplacedShapes.has(drawable.shape));
	}
}

export type PartTemplate = DrawMesh | string;
const templateOrigin = /* Exact arithmetic: exact shapes are already in world meters. */ [
	0, 0, 0
] as const;

export function readTemplateOrigin({ shape }: Drawable, template: PartTemplate): Vec3 {
	return typeof template === 'string' && shape.kind === 'box' ? shape.center : templateOrigin;
}

export function readTemplateMesh({ shape }: Drawable, template: PartTemplate, smooth: boolean) {
	if (typeof template !== 'string') return template;
	if (shape.kind !== 'box') throw new RangeError('A translated template requires a box');
	return createDrawMesh(shapeArrays({ ...shape, center: templateOrigin }), smooth);
}

export function createPartProjector(
	materials: IndividualMaterials,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean
) {
	const frozen = new WeakMap<Shape, DrawMesh>();
	return (drawable: Drawable): ProjectedPart => {
		const { shape } = drawable;
		const part = projectPart(drawable, materials, palette, landscape, frozen.get(shape));
		if (
			!part.arrays ||
			!Object.isFrozen(shape) ||
			drawable.finish === 'glass' ||
			drawable.finish === 'shadow' ||
			drawable.warp ||
			(drawable.fillAlpha ?? 1) < 1 ||
			drawable.opacity !== undefined
		)
			return part;
		if (shape.kind === 'box') {
			if (!Object.isFrozen(shape.size) || !Object.isFrozen(shape.center)) return part;
			if (shape.size.every((size) => size > 0))
				return { ...part, template: `${shape.size.join('/')}/${shape.rotation}` };
		}
		if (
			shape.kind === 'prism' &&
			(!Object.isFrozen(shape.polygon) || !shape.polygon.every(Object.isFrozen))
		)
			return part;
		if (
			shape.kind === 'mesh' &&
			!hasMeshBuffers(shape) &&
			!readPackedMesh(shape) &&
			(!Object.isFrozen(shape.positions) || !Object.isFrozen(shape.indices))
		)
			return part;
		frozen.set(shape, part.arrays);
		return { ...part, template: part.arrays };
	};
}

export function projectPart(
	drawable: Drawable,
	materials: IndividualMaterials,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean,
	sharedMesh?: DrawMesh
) {
	drawable = guardPartTransform(drawable);
	const arrays = projectArrays(drawable.shape);
	const bounds = new Box3().setFromArray(arrays.positions);
	const fieldGrid = usesTerrainDisplacement(drawable);
	const sources = strokeSources(drawable, arrays, landscape || fieldGrid).filter(
		({ edges }) => edges.segments.length > 0
	);

	const fill = needsIndividualFill(drawable)
		? separateFill(drawable, arrays, palette, landscape, materials.vertex, bounds)
		: undefined;
	const individual =
		fill && drawable.warp
			? separateStrokes(
					sources,
					materials,
					drawable.warp,
					arrays.positions,
					fill.section,
					fill.time
				)
			: [];

	return {
		drawable,
		bounds,
		fill,
		individual,
		castPositions: fill ? undefined : arrays.positions,
		arrays:
			fill || drawable.finish === 'line' || !arrays.indices.length
				? undefined
				: (sharedMesh ?? createDrawMesh(arrays, landscape)),
		sources: individual.length
			? []
			: sources.map((source) => ({
					...source,
					bounds: new Box3().setFromArray(source.edges.segments)
				}))
	};
}

export type ProjectedPart = ReturnType<typeof projectPart> & { template?: PartTemplate };

export function setPartWarp({ fill, drawable, bounds, individual }: ProjectedPart) {
	const warp = fill?.warp;
	const amount = Math.fround(drawable.warp?.amount ?? 0);
	if (!warp || amount === readPartWarp(fill.mesh)) return;
	fill.mesh.userData.warpAmount = amount;
	if (fill.veil) fill.veil.userData.warpAmount = amount;
	const displayed = warp.updateBounds?.(amount);
	if (displayed) bounds.copy(displayed);
	fill.displaced?.update(drawable, bounds);
	for (const { line, updateBounds } of individual) {
		line.userData.warpAmount = amount;
		updateBounds?.(amount);
	}
	return true;
}

export function styleIndividual(
	part: ProjectedPart,
	look: PartLook,
	materials: IndividualMaterials,
	landscape: boolean
) {
	const { fill, individual, drawable } = part;
	if (fill) {
		const { mesh, drawing } = fill;
		fill.section.set(...sectionPlane(drawable.section));
		fill.time.set(...timeBounds(drawable.time));
		const shade = drawable.finish === 'shadow';
		const transparent = look.opacity < 1;
		const polygonOffset = !landscape && drawable.finish !== 'glass';
		const blending = shade ? CustomBlending : NormalBlending;
		const material = drawing.material;
		if (
			material.transparent !== transparent ||
			material.polygonOffset !== polygonOffset ||
			material.blending !== blending
		)
			material.needsUpdate = true;
		Object.assign(material, {
			opacity: look.opacity,
			transparent,
			polygonOffset,
			blending,
			blendEquation: MinEquation,
			blendSrc: OneFactor,
			blendDst: OneFactor,
			depthTest: !shade,
			depthWrite: !transparent && !shade
		});
		material.color.copy(look.color);
		drawing.terrain.value = Number(drawable.finish === 'terrain');
		drawing.flat.value = Number(drawable.flat === true || shade);
		drawing.heightScale.value = drawable.heightScale ?? 1;
		drawing.hatch.value = drawable.hatch ?? 0;
		drawing.grain.amount.value = drawable.grain?.amount ?? 0;
		drawing.grain.cell.value = drawable.grain?.cellM ?? 1;
		const { top, lit, shadow } = drawable.faces ?? levels;
		drawing.faces.value.set(top, lit, shadow);
		mesh.visible = look.opacity > 0;
		mesh.scale.z = look.scale;
		mesh.position.z = look.offset;
		if (look.veil && !fill.veil) {
			const depth = fill.displaced
				? (fill.depth ??= materials.terrainVeil(fill.displaced.vertex))
				: fill.warp
					? materials.warpVeil
					: materials.veil;
			fill.veil = new Mesh(mesh.geometry, depth);
			if (fill.displaced) fill.veil.onBeforeRender = fill.displaced.flush;
			fill.veil.userData.stageSection = fill.section;
			fill.veil.userData.stageTime = fill.time;
			fill.veil.userData.warpAmount = readPartWarp(mesh);
			fill.veil.renderOrder = defaults.stageVeilOrder;
			mesh.add(fill.veil);
		} else if (!look.veil && fill.veil) {
			mesh.remove(fill.veil);
			fill.veil.dispose();
			fill.veil = undefined;
		}
	}
	for (const { line, ink, explicit, hidden } of individual) {
		const opacity = explicit
			? look.strokeOpacity * (hidden ? look.hidden : 1)
			: line.material.opacity;
		const { r, g, b } = look.strokeColor;
		ink.set(r, g, b, opacity);
		line.userData.stageStrokeWidth = look.width;
		line.userData.stageStrokeRecede = look.recede;
		line.visible = look.visible && opacity > 0;
		line.scale.z = look.scale;
		line.position.z = look.offset;
		line.frustumCulled = !drawable.vertical && !drawable.warp;
	}
}
