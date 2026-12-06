import { defaults } from '../../../config/stage';
import type { Bounds3 } from '../../core/geometry';
import { readBoundaryEdges, readCreaseEdges, type DrawEdges } from '../../core/mesh';
import {
	GreaterDepth,
	type OrthographicCamera,
	InstancedBufferAttribute,
	type Node,
	Line2NodeMaterial,
	NormalBlending,
	Vector3
} from 'three/webgpu';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { individualSectionMask } from './dissection';
import {
	attribute,
	cameraFar,
	cameraNear,
	context,
	diffuseColor,
	materialColor,
	positionView,
	uniform,
	vec4,
	viewZToOrthographicDepth
} from 'three/tsl';

const xyzComponents = /* Exact arithmetic: XYZ components per vertex. */ 3;

export type Edges = DrawEdges;

export function creases(
	positions: readonly number[],
	indices: readonly number[],
	creaseAngleRad?: number,
	vertices?: number[],
	faces?: DrawEdges['faces'],
	groups?: readonly number[]
): Edges {
	return readCreaseEdges(positions, indices, {
		dot: Math.cos(creaseAngleRad ?? defaults.stageCreaseAngleRad),
		perMeter: defaults.stageEdgeWeldPerM,
		vertices,
		faces,
		groups
	});
}

export function boundaries(
	positions: readonly number[],
	indices: readonly number[],
	perCell = false,
	vertices?: number[]
): Edges {
	return readBoundaryEdges(positions, indices, {
		perMeter: defaults.stageEdgeWeldPerM,
		perCell,
		vertices
	});
}

type LineArrays = { [K in 'segments' | 'fronts' | 'backs']: number[] | Float32Array };

function floatArray(values: number[] | Float32Array) {
	return values instanceof Float32Array ? values : new Float32Array(values);
}

export function lineGeometry({ segments, fronts, backs }: LineArrays) {
	const geometry = new LineSegmentsGeometry().setPositions(segments);
	geometry.setAttribute('baseStart', geometry.getAttribute('instanceStart'));
	geometry.setAttribute('baseEnd', geometry.getAttribute('instanceEnd'));
	if (fronts.length) {
		geometry.setAttribute(
			'edgeFront',
			new InstancedBufferAttribute(floatArray(fronts), xyzComponents)
		);
		geometry.setAttribute(
			'edgeBack',
			new InstancedBufferAttribute(floatArray(backs), xyzComponents)
		);
	}
	return geometry;
}

/** Supplies displaced endpoints before Line2 expands the screen-space ribbon. */
export function lineEndpointContext(start: Node<'vec3'>, end: Node<'vec3'>) {
	return context({
		getAttribute: (name: string) => {
			if (name === 'instanceStart') return start;
			if (name === 'instanceEnd') return end;
			return null;
		}
	});
}

export function edgeGeometry(
	positions: readonly number[],
	indices: readonly number[],
	creaseAngleRad?: number
) {
	return lineGeometry(creases(positions, indices, creaseAngleRad));
}

export function pencilMaterials(landscape: boolean) {
	const options = { depthWrite: false, transparent: true };
	const pencilBias = landscape
		? { polygonOffset: true, polygonOffsetUnits: defaults.stageTerrainPencilDepthBias }
		: {};
	const outer = new Line2NodeMaterial({ ...options, linewidth: defaults.stageOuterStrokePx });
	const crease = new Line2NodeMaterial({
		...options,
		...pencilBias,
		linewidth: landscape
			? defaults.stageLandscapeCreaseStrokePx
			: defaults.stageObjectCreaseStrokePx
	});
	const gridDepth = {
		// The screen-space ribbon extends beyond the terrain-draped centerline.
		polygonOffset: true,
		polygonOffsetFactor: defaults.stageGridDepthFactor,
		polygonOffsetUnits: defaults.stageGridDepthBias,
		// Rasterized coverage keeps shared caps solid where the drape crosses triangles.
		alphaToCoverage: false
	};
	const grid = new Line2NodeMaterial({
		...options,
		...gridDepth,
		linewidth: defaults.stageGridStrokePx
	});
	const gridBoundary = new Line2NodeMaterial({
		...options,
		...gridDepth,
		linewidth: defaults.stageGridBoundaryStrokePx
	});
	return { outer, crease, grid, gridBoundary };
}

export function strokeMaterials(landscape = false) {
	const eye = uniform(new Vector3());
	const silhouette = edgeSilhouette(
		eye,
		attribute('edgeFront', 'vec3'),
		attribute('edgeBack', 'vec3')
	);
	const { outer, crease, grid, gridBoundary } = pencilMaterials(landscape);
	const options = { depthWrite: false, transparent: true };
	const ground = new Line2NodeMaterial({ ...options, linewidth: defaults.stageGroundStrokePx });
	const inside = individualSectionMask();
	outer.maskNode = silhouette.and(inside);
	crease.maskNode = silhouette.not().and(inside);
	grid.maskNode = inside;
	gridBoundary.maskNode = inside;
	// Explicit strokes lie on faces; `pull` lifts them toward the eye in meters so the face in
	// front of them decides visibility, and `near` and `far` bound the picture's view depth.
	const depth = {
		pull: uniform(/* Exact arithmetic: zero initial depth pull, near plane or recession. */ 0),
		near: uniform(/* Exact arithmetic: zero initial depth pull, near plane or recession. */ 0),
		far: uniform(/* Exact arithmetic: normalized far plane ends at one. */ 1)
	};
	return {
		eye,
		silhouette,
		outer,
		crease,
		grid,
		gridBoundary,
		ground,
		depth,
		materials: new Set([outer, crease, grid, gridBoundary, ground])
	};
}

export function edgeSilhouette(
	eye: Node<'vec3'>,
	frontNormal: Node<'vec3'>,
	backNormal: Node<'vec3'>
) {
	const front = frontNormal.dot(eye).greaterThan(defaults.stageEdgeFacingTolerance);
	const back = backNormal.dot(eye).greaterThan(defaults.stageEdgeFacingTolerance);
	return front.and(back.not()).or(back.and(front.not()));
}

/** One explicit stroke layer: the visible pass, or the hidden pass drawn only where a nearer
 * surface covers the stroke. `recede` lightens strokes with their view depth. */
export function explicitStroke(
	depth: ReturnType<typeof strokeMaterials>['depth'],
	hidden = false,
	style?: { color: Node<'vec3'>; recede: Node<'float'> }
) {
	const material = new Line2NodeMaterial({
		transparent: true,
		blending: NormalBlending,
		depthWrite: false,
		alphaToCoverage: false,
		linewidth: defaults.stageExplicitStrokePx
	});
	if (hidden) material.depthFunc = GreaterDepth;
	const recede = uniform(
		/* Exact arithmetic: zero initial depth pull, near plane or recession. */ 0
	);
	const distance = positionView.z
		.negate()
		.sub(depth.near)
		.div(depth.far.sub(depth.near).max(defaults.stageStrokeDepthFloor))
		.clamp(
			/* Exact arithmetic: lower bound of a unit interval. */ 0,
			/* Exact arithmetic: upper bound of a unit interval. */ 1
		);
	// Keep line coverage but blend the ink into all preceding layers, including other translucent fills.
	material.outputNode = vec4(
		style?.color ?? materialColor,
		diffuseColor.a.mul(distance.mul(style?.recede ?? recede).oneMinus())
	);
	material.depthNode = viewZToOrthographicDepth(
		positionView.z.add(depth.pull),
		cameraNear,
		cameraFar
	);
	return { material, recede };
}

/** Strokes on a face are lifted about two and a half CSS pixels toward the eye. */
const strokePullPx = defaults.stageStrokePullPx;

/** Sets the stroke lift and the view-depth range of the visible bounds for one frame. */
export function setStrokeDepth(
	strokes: ReturnType<typeof strokeMaterials>,
	camera: OrthographicCamera,
	{ min, max }: Bounds3,
	metersPerPixel: number
) {
	const [ex, ey, ez] = strokes.eye.value.toArray();
	const { x, y, z } = camera.position;
	let near = Infinity;
	let far = -Infinity;
	for (const cx of [min[0], max[0]])
		for (const cy of [min[1], max[1]])
			for (const cz of [min[2], max[2]]) {
				const depth = -((cx - x) * ex + (cy - y) * ey + (cz - z) * ez);
				near = Math.min(near, depth);
				far = Math.max(far, depth);
			}
	strokes.depth.near.value = near;
	strokes.depth.far.value = far;
	strokes.depth.pull.value = strokePullPx * metersPerPixel;
}
