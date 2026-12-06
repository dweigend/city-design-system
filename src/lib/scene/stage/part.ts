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
import { createDrawMesh } from '../../core/mesh';
import { individualSectionMask, sectionPlane } from './dissection';
import { boundaries, creases, lineGeometry, type Edges } from './edges';
import { shapeArrays } from '../surface';
import type { individualMaterials } from './individual-materials';
import { fillMaterial } from './material';
import type { PartLook } from './rows';
import { levels, type drawingPalette } from './tone';
import {
	fillWarpNormals,
	readPartWarp,
	strokeWarpAttributes,
	warpBounds,
	warpedPosition
} from './warp';

type IndividualMaterials = ReturnType<typeof individualMaterials>;

const noNormals = new Float32Array(/* Exact arithmetic: explicit lines have no normal data. */ 0);

type StrokeSpec = { kind: 'edge' | 'grid' | 'rim' | 'explicit'; edges: Edges };
export type StrokeSource = StrokeSpec & { bounds: Box3 };

export function renderOrder(drawable: Drawable) {
	if (drawable.finish === 'shadow') return 1;
	return drawable.strokeSegments ? defaults.stageExplicitFillOrder : 0;
}

function partsEdges(drawable: Drawable, { positions, indices }: ReturnType<typeof shapeArrays>) {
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
	arrays: ReturnType<typeof shapeArrays>,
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

function landscapeEdges(
	drawable: Drawable,
	{ positions, indices }: ReturnType<typeof shapeArrays>
): StrokeSpec[] {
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

function plainGeometry(arrays: ReturnType<typeof shapeArrays>, smooth: boolean) {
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
	fill.computeVertexNormals();
	fill.computeBoundingBox();
	return fill;
}

/** Reuses the standalone terrain mesh and field texture when the raster window is unchanged. */
export function replaceTerrain(part: ProjectedPart, drawable: Drawable) {
	const { fill, drawable: previous } = part;
	const field = drawable.terrainField;
	const oldField = previous.terrainField;
	if (
		!fill?.drawing.atlas ||
		fill.warp ||
		drawable.finish !== 'terrain' ||
		previous.finish !== 'terrain' ||
		drawable.warp ||
		drawable.creaseAngleRad !== undefined ||
		drawable.strokeSegments ||
		drawable.boundaryStroke ||
		part.sources.length ||
		part.individual.length ||
		!field ||
		!oldField ||
		field.columns !== oldField.columns ||
		field.rows !== oldField.rows ||
		field.width !== oldField.width ||
		field.depth !== oldField.depth
	)
		return false;

	const arrays = shapeArrays(drawable.shape);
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
	if (field !== oldField) fill.drawing.atlas.update(field.samples);
	return true;
}

function separateFill(
	drawable: Drawable,
	arrays: ReturnType<typeof shapeArrays>,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean,
	vertex: IndividualMaterials['vertex']
) {
	const fill = plainGeometry(arrays, landscape);
	const warp = drawable.warp && prepareFillWarp(fill, drawable.warp.fill, arrays, landscape);
	const normal =
		warp &&
		drawable.finish !== 'shadow' &&
		drawable.finish !== 'line' &&
		drawable.finish !== 'terrain'
			? fillWarpNormals(fill, warp.offsets)
			: undefined;
	const drawing = fillMaterial(palette, drawable.terrainField, normal);
	const mesh = new Mesh(fill, drawing.material);
	const section = new Vector4(...sectionPlane(drawable.section));
	mesh.userData.stageSection = section;
	const time = new Vector2(...timeBounds(drawable.time));
	mesh.userData.stageTime = time;
	drawing.material.vertexNode = vertex;
	drawing.material.maskNode = individualSectionMask();
	mesh.renderOrder = renderOrder(drawable);
	if (warp) {
		drawing.material.positionNode = warpedPosition();
		if (drawable.finish === 'terrain') {
			// Mesh.raycast reads these positions on demand against the displayed bounds.
			const basePosition = mesh.getVertexPosition.bind(mesh);
			mesh.getVertexPosition = (index, point) => {
				basePosition(index, point);
				const amount = readPartWarp(mesh);
				point.x = Math.fround(point.x + warp.offsets[2 * index] * amount);
				point.y = Math.fround(point.y + warp.offsets[2 * index + 1] * amount);
				return point;
			};
		}
	}
	return {
		mesh,
		drawing,
		section,
		time,
		warp,
		veil: undefined as Mesh<BufferGeometry, MeshBasicNodeMaterial> | undefined
	};
}

function prepareFillWarp(
	geometry: BufferGeometry,
	fill: readonly number[],
	arrays: ReturnType<typeof shapeArrays>,
	landscape: boolean
) {
	const offsets = new Float32BufferAttribute(
		landscape ? fill : arrays.indices.flatMap((i) => [fill[2 * i], fill[2 * i + 1]]),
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
	positions: readonly number[],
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

export function projectPart(
	drawable: Drawable,
	materials: IndividualMaterials,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean
) {
	const arrays = shapeArrays(drawable.shape);
	const bounds = new Box3().setFromArray(arrays.positions);
	const sources = strokeSources(drawable, arrays, landscape).filter(
		({ edges }) => edges.segments.length > 0
	);

	const fill = needsIndividualFill(drawable)
		? separateFill(drawable, arrays, palette, landscape, materials.vertex)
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
				: createDrawMesh(arrays, landscape),
		sources: individual.length
			? []
			: sources.map((source) => ({
					...source,
					bounds: new Box3().setFromArray(source.edges.segments)
				}))
	};
}

export type ProjectedPart = ReturnType<typeof projectPart>;

export function setPartWarp({ fill, drawable, bounds, individual }: ProjectedPart) {
	const warp = fill?.warp;
	const amount = Math.fround(drawable.warp?.amount ?? 0);
	if (!warp || amount === readPartWarp(fill.mesh)) return;
	fill.mesh.userData.warpAmount = amount;
	if (fill.veil) fill.veil.userData.warpAmount = amount;
	const displayed = warp.updateBounds?.(amount);
	if (displayed) bounds.copy(displayed);
	for (const { line, updateBounds } of individual) {
		line.userData.warpAmount = amount;
		updateBounds?.(amount);
	}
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
			const depth = fill.warp ? materials.warpVeil : materials.veil;
			fill.veil = new Mesh(mesh.geometry, depth);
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
