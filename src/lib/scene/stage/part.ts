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
	Vector4
} from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import type { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Drawable } from '../surface';
import { individualSectionMask, sectionPlane } from './dissection';
import {
	boundaries,
	creases,
	edgeSilhouette,
	explicitStroke,
	lineGeometry,
	type Edges,
	type strokeMaterials
} from './edges';
import { shapeArrays } from './geometry';
import { fillMaterial } from './material';
import type { PartLook } from './rows';
import { levels, type drawingPalette } from './tone';
import {
	fillWarpNormals,
	strokeWarp,
	strokeWarpNormals,
	warpBounds,
	warpedPosition,
	warpUniform
} from './warp';

type StrokeSpec = { kind: 'edge' | 'grid' | 'rim' | 'explicit'; edges: Edges };
export type StrokeSource = StrokeSpec & { bounds: Box3 };

export function renderOrder(drawable: Drawable) {
	if (drawable.finish === 'shadow') return 1;
	return drawable.strokeSegments ? defaults.stageExplicitFillOrder : 0;
}

function partsEdges(drawable: Drawable, { positions, indices }: ReturnType<typeof shapeArrays>) {
	const vertices = drawable.warp ? [] : undefined;
	const faces = drawable.warp ? { fronts: [], backs: [] } : undefined;
	if (!drawable.creaseGroups)
		return creases(positions, indices, drawable.creaseAngleRad, vertices, faces);
	const merged: Edges = { segments: [], fronts: [], backs: [], vertices, faces };
	let start = 0;
	for (const end of drawable.creaseGroups) {
		const own = creases(
			positions,
			indices.slice(start, end),
			drawable.creaseAngleRad,
			vertices,
			faces
		);
		for (const key of ['segments', 'fronts', 'backs'] as const)
			for (const value of own[key]) merged[key].push(value);
		start = end;
	}
	return merged;
}

function strokeSources(
	drawable: Drawable,
	arrays: ReturnType<typeof shapeArrays>,
	landscape: boolean
): StrokeSpec[] {
	const { positions, indices } = arrays;
	if (drawable.strokeSegments)
		return [
			{
				kind: 'explicit',
				edges: { segments: [...drawable.strokeSegments], fronts: [], backs: [] }
			}
		];
	if (landscape && drawable.finish === 'line')
		return [
			{ kind: 'grid', edges: boundaries(positions, indices, true, drawable.warp ? [] : undefined) },
			{ kind: 'rim', edges: boundaries(positions, indices, false, drawable.warp ? [] : undefined) }
		];
	const fold = drawable.creaseAngleRad !== undefined;
	const edges =
		!landscape || fold
			? partsEdges(drawable, arrays)
			: boundaries(
					positions,
					drawable.boundaryStroke ? indices : [],
					false,
					drawable.warp ? [] : undefined
				);
	return [{ kind: 'edge', edges }];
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
	landscape: boolean
) {
	const fill = plainGeometry(arrays, landscape);
	const warp = drawable.warp && prepareFillWarp(fill, drawable.warp.fill, arrays, landscape);
	const normal =
		warp &&
		drawable.finish !== 'shadow' &&
		drawable.finish !== 'line' &&
		drawable.finish !== 'terrain'
			? fillWarpNormals(fill, warp.offsets, warp.amount)
			: undefined;
	const drawing = fillMaterial(palette, drawable.terrainField, normal);
	const mesh = new Mesh(fill, drawing.material);
	const section = new Vector4(...sectionPlane(drawable.section));
	mesh.userData.stageSection = section;
	drawing.material.maskNode = individualSectionMask();
	mesh.renderOrder = renderOrder(drawable);
	if (warp) {
		drawing.material.positionNode = warpedPosition(warp.amount);
		if (drawable.finish === 'terrain') {
			// Mesh.raycast reads these positions on demand against the displayed bounds.
			const basePosition = mesh.getVertexPosition.bind(mesh);
			mesh.getVertexPosition = (index, point) => {
				basePosition(index, point);
				point.x = Math.fround(point.x + warp.offsets[2 * index] * warp.amount.value);
				point.y = Math.fround(point.y + warp.offsets[2 * index + 1] * warp.amount.value);
				return point;
			};
		}
	}
	return {
		mesh,
		drawing,
		section,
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
		amount: warpUniform(),
		offsets: offsets.array,
		updateBounds: warpBounds(geometry, geometry.getAttribute('position').array, offsets.array)
	};
}

function separateStrokes(
	sources: StrokeSpec[],
	strokes: ReturnType<typeof strokeMaterials>,
	drawable: Drawable,
	warp: NonNullable<ReturnType<typeof separateFill>['warp']>,
	positions: readonly number[],
	section: Vector4
) {
	const offsetsByVertex = drawable.warp?.fill ?? [];
	return sources.flatMap(({ kind, edges }) => {
		const geometry = lineGeometry(edges);
		const explicit = kind === 'explicit';
		const offsets = explicit
			? drawable.warp?.stroke
			: edges.vertices?.flatMap((i) => [offsetsByVertex[2 * i], offsetsByVertex[2 * i + 1]]);
		const packed = offsets && new Float32Array(offsets);
		const endpoints = packed && strokeWarp(geometry, packed, warp.amount);
		const updateBounds = packed && warpBounds(geometry, segmentData(geometry).array, packed);
		const silhouette =
			edges.faces &&
			edgeSilhouette(
				strokes.eye,
				strokeWarpNormals(
					geometry,
					'warpFront',
					edges.faces.fronts,
					positions,
					offsetsByVertex,
					warp.amount
				),
				strokeWarpNormals(
					geometry,
					'warpBack',
					edges.faces.backs,
					positions,
					offsetsByVertex,
					warp.amount
				)
			);
		const base =
			kind === 'edge'
				? [strokes.crease, strokes.outer]
				: [kind === 'grid' ? strokes.grid : strokes.gridBoundary];
		const painters = explicit
			? [explicitStroke(strokes.depth), explicitStroke(strokes.depth, true)].map((stroke) => ({
					...stroke,
					owned: true,
					shared: undefined
				}))
			: base.map((shared) => {
					const owned = drawable.finish === 'line' || !!endpoints;
					return { material: owned ? shared.clone() : shared, recede: undefined, owned, shared };
				});
		return painters.map(({ material, recede, owned, shared }, index) => {
			const line = new LineSegments2(geometry, material);
			line.userData.stageSection = section;
			if (endpoints) material.contextNode = endpoints;
			const inside = individualSectionMask();
			if (explicit) material.maskNode = inside;
			if (silhouette) material.maskNode = (index === 0 ? silhouette.not() : silhouette).and(inside);
			line.renderOrder = explicit
				? defaults.stageExplicitStrokeOrder
				: defaults.stageDerivedStrokeBaseOrder + index;
			return {
				line,
				kind,
				recede,
				owned,
				shared,
				updateBounds: index === 0 ? updateBounds : undefined,
				hidden: explicit && index === 1
			};
		});
	});
}

export function projectPart(
	drawable: Drawable,
	strokes: ReturnType<typeof strokeMaterials>,
	palette: ReturnType<typeof drawingPalette>,
	landscape: boolean
) {
	const arrays = shapeArrays(drawable.shape);
	const bounds = new Box3().setFromArray(arrays.positions);
	const sources = strokeSources(drawable, arrays, landscape).filter(
		({ edges }) => edges.segments.length > 0
	);
	const standalone =
		drawable.finish === 'terrain' ||
		drawable.finish === 'shadow' ||
		drawable.warp !== undefined ||
		drawable.terrainField !== undefined;
	const fill = standalone ? separateFill(drawable, arrays, palette, landscape) : undefined;
	const individual = fill?.warp
		? separateStrokes(sources, strokes, drawable, fill.warp, arrays.positions, fill.section)
		: [];
	return {
		drawable,
		bounds,
		fill,
		individual,
		arrays: fill ? undefined : arrays,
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
	if (!warp || amount === warp.amount.value) return;
	warp.amount.value = amount;
	const displayed = warp.updateBounds?.(amount);
	if (displayed) bounds.copy(displayed);
	for (const { updateBounds } of individual) updateBounds?.(amount);
}

export function styleIndividual(
	part: ProjectedPart,
	look: PartLook,
	veilMaterial: MeshBasicNodeMaterial,
	landscape: boolean
) {
	const { fill, individual, drawable } = part;
	if (fill) {
		const { mesh, drawing } = fill;
		fill.section.set(...sectionPlane(drawable.section));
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
			const depth = fill.warp ? veilMaterial.clone() : veilMaterial;
			if (fill.warp) depth.positionNode = material.positionNode;
			fill.veil = new Mesh(mesh.geometry, depth);
			fill.veil.userData.stageSection = fill.section;
			fill.veil.renderOrder = defaults.stageVeilOrder;
			mesh.add(fill.veil);
		} else if (!look.veil && fill.veil) {
			mesh.remove(fill.veil);
			fill.veil.dispose();
			if (fill.warp) fill.veil.material.dispose();
			fill.veil = undefined;
		}
	}
	for (const { line, kind, hidden, recede, owned, shared } of individual) {
		if (owned && shared)
			line.material.color.copy(kind === 'grid' || kind === 'rim' ? look.strokeColor : shared.color);
		if (recede) {
			line.material.color.copy(look.strokeColor);
			line.material.opacity = look.strokeOpacity * (hidden ? look.hidden : 1);
			line.material.linewidth = look.width * (hidden ? defaults.stageHiddenStrokeWidthRatio : 1);
			recede.value = look.recede;
		}
		line.visible = look.visible && line.material.opacity > 0;
		line.scale.z = look.scale;
		line.position.z = look.offset;
		line.frustumCulled = !drawable.vertical && !drawable.warp;
	}
}
