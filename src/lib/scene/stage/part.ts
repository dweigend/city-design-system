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
	Sphere,
	Vector3,
	Vector4
} from 'three/webgpu';
import { LineSegments2 } from 'three/addons/lines/webgpu/LineSegments2.js';
import type { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { Drawable } from '../surface';
import { individualSectionMask, sectionPlane } from './dissection';
import {
	boundaries,
	creases,
	explicitStroke,
	lineGeometry,
	type Edges,
	type strokeMaterials
} from './edges';
import { shapeArrays } from './geometry';
import { fillMaterial } from './material';
import type { PartLook } from './rows';
import { levels, type drawingPalette } from './tone';
import { updateWarpNormals } from './warp-normals';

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

type WarpTarget = {
	array: Float32Array;
	base: Float32Array;
	offsets: readonly number[];
};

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
		fill.warpTargets.length ||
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
	const drawing = fillMaterial(palette, drawable.terrainField);
	const mesh = new Mesh(fill, drawing.material);
	const section = new Vector4(...sectionPlane(drawable.section));
	mesh.userData.stageSection = section;
	drawing.material.maskNode = individualSectionMask();
	mesh.renderOrder = renderOrder(drawable);
	const warp = drawable.warp;
	const warpTargets: WarpTarget[] = [];
	if (warp) {
		const array = fill.attributes.position.array as Float32Array;
		const offsets = landscape
			? warp.fill
			: arrays.indices.flatMap((i) => [warp.fill[2 * i], warp.fill[2 * i + 1]]);
		warpTargets.push({ array, base: array.slice(), offsets });
	}
	return {
		mesh,
		drawing,
		section,
		warpTargets,
		warpAmount: /* Exact arithmetic: initially no warp has been applied. */ 0,
		veil: undefined as Mesh | undefined
	};
}

function separateStrokes(
	sources: StrokeSpec[],
	strokes: ReturnType<typeof strokeMaterials>,
	drawable: Drawable,
	warp: NonNullable<Drawable['warp']>,
	targets: WarpTarget[],
	section: Vector4
) {
	return sources.flatMap(({ kind, edges }) => {
		const geometry = lineGeometry(edges);
		const explicit = kind === 'explicit';
		const offsets = explicit
			? warp.stroke
			: edges.vertices?.flatMap((i) => [warp.fill[2 * i], warp.fill[2 * i + 1]]);
		if (offsets) {
			const array = segmentData(geometry).array as Float32Array;
			targets.push({ array, base: array.slice(), offsets });
		}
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
					const owned = drawable.finish === 'line';
					return { material: owned ? shared.clone() : shared, recede: undefined, owned, shared };
				});
		return painters.map(({ material, recede, owned, shared }, index) => {
			const line = new LineSegments2(geometry, material);
			line.userData.stageSection = section;
			if (explicit) material.maskNode = individualSectionMask();
			line.renderOrder = explicit
				? defaults.stageExplicitStrokeOrder
				: defaults.stageDerivedStrokeBaseOrder + index;
			return {
				line,
				kind,
				recede,
				owned,
				shared,
				faces: edges.faces,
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
	const individual =
		fill && drawable.warp
			? separateStrokes(sources, strokes, drawable, drawable.warp, fill.warpTargets, fill.section)
			: [];
	return {
		drawable,
		bounds,
		fill,
		individual,
		arrays: fill ? undefined : arrays,
		warpPositions:
			drawable.warp && individual.some(({ faces }) => faces) ? arrays.positions : undefined,
		sources: individual.length
			? []
			: sources.map((source) => ({
					...source,
					bounds: new Box3().setFromArray(source.edges.segments)
				}))
	};
}

export type ProjectedPart = ReturnType<typeof projectPart>;

function warpNormals(
	geometry: LineSegmentsGeometry,
	faces: NonNullable<Edges['faces']>,
	positions: readonly number[],
	offsets: readonly number[],
	amount: number
) {
	const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
	function moveVertex(point: Vector3, vertex: number) {
		const i = vertex * /* Exact arithmetic: XYZ components per vertex. */ 3;
		point.set(
			positions[i] + amount * offsets[vertex * 2],
			positions[i + 1] + amount * offsets[vertex * 2 + 1],
			positions[i + 2]
		);
	}
	for (const [name, triangles] of [
		['edgeFront', faces.fronts],
		['edgeBack', faces.backs]
	] as const) {
		const attribute = geometry.getAttribute(name);
		for (let i = 0; i < triangles.length; i += 3) {
			moveVertex(a, triangles[i]);
			moveVertex(b, triangles[i + 1]);
			moveVertex(c, triangles[i + 2]);
			b.sub(a).cross(c.sub(a)).normalize();
			attribute.setXYZ(
				i / /* Exact arithmetic: convert a packed XYZ offset to a vertex index. */ 3,
				b.x,
				b.y,
				b.z
			);
		}
		attribute.needsUpdate = true;
	}
}

function updateWarpBounds(geometry: BufferGeometry, vertices: ArrayLike<number>) {
	const box = (geometry.boundingBox ??= new Box3()).setFromArray(vertices);
	// The box encloses every warped vertex. Its sphere is conservative for culling.
	box.getBoundingSphere((geometry.boundingSphere ??= new Sphere()));
	return box;
}

export function warpPart({ fill, drawable, bounds, individual, warpPositions }: ProjectedPart) {
	const amount = drawable.warp?.amount ?? 0;
	if (!fill || !fill.warpTargets.length || amount === fill.warpAmount) return;
	fill.warpAmount = amount;
	for (const { array, base, offsets } of fill.warpTargets) {
		for (let point = 0; point < offsets.length / 2; point++) {
			const i = point * /* Exact arithmetic: XYZ components per point. */ 3;
			array[i] = base[i] + amount * offsets[2 * point];
			array[i + 1] = base[i + 1] + amount * offsets[2 * point + 1];
		}
	}
	const geometry = fill.mesh.geometry;
	geometry.attributes.position.needsUpdate = true;
	// Shadow fills are flat-shaded and never use their vertex normals.
	if (drawable.finish !== 'shadow') updateWarpNormals(geometry);
	bounds.copy(updateWarpBounds(geometry, geometry.getAttribute('position').array));
	const strokes = new Map(individual.map(({ line, faces }) => [line.geometry, faces]));
	for (const [geometry, faces] of strokes) {
		if (faces && warpPositions && drawable.warp)
			warpNormals(geometry, faces, warpPositions, drawable.warp.fill, amount);
		const endpoints = segmentData(geometry);
		endpoints.needsUpdate = true;
		updateWarpBounds(geometry, endpoints.array);
	}
}

export function styleIndividual(
	part: ProjectedPart,
	look: PartLook,
	veilMaterial: Mesh['material'],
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
			fill.veil = new Mesh(mesh.geometry, veilMaterial);
			fill.veil.userData.stageSection = fill.section;
			fill.veil.renderOrder = defaults.stageVeilOrder;
			mesh.add(fill.veil);
		} else if (!look.veil && fill.veil) {
			mesh.remove(fill.veil);
			fill.veil.dispose();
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
