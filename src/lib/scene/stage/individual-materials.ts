import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { mix, positionGeometry, positionLocal, reference, uniform } from 'three/tsl';
import { defaults } from '../../../config/stage';
import { individualSectionMask } from './dissection';
import {
	edgeSilhouette,
	explicitStroke,
	lineEndpointContext,
	pencilMaterials,
	type strokeMaterials
} from './edges';
import { timedIndividualVertex } from './time';
import { warpedPosition, warpedStrokeEndpoint, warpedStrokeNormals } from './warp';

export function individualMaterials(
	strokes: ReturnType<typeof strokeMaterials>,
	landscape: boolean,
	year: Node<'float'>
) {
	const veil = new MeshBasicNodeMaterial({ colorWrite: false });
	const warpVeil = new MeshBasicNodeMaterial({ colorWrite: false });
	const inside = individualSectionMask();
	veil.maskNode = inside;
	warpVeil.maskNode = inside;
	warpVeil.positionNode = warpedPosition();

	const { outer, crease, grid, gridBoundary } = pencilMaterials(landscape);
	const silhouette = edgeSilhouette(strokes.eye, ...warpedStrokeNormals());
	outer.maskNode = silhouette.and(inside);
	crease.maskNode = silhouette.not().and(inside);
	outer.colorNode = uniform(strokes.outer.color).rgb;
	crease.colorNode = uniform(strokes.crease.color).rgb;
	const ink = reference('userData.stageStroke', 'vec4', null);
	grid.colorNode = gridBoundary.colorNode = ink.rgb;
	grid.maskNode = gridBoundary.maskNode = inside;

	const recede = reference('userData.stageStrokeRecede', 'float', null);
	const front = explicitStroke(strokes.depth, false, { color: ink.rgb, recede }).material;
	const back = explicitStroke(strokes.depth, true, { color: ink.rgb, recede }).material;
	const start = warpedStrokeEndpoint('baseStart', 'warpStartOffset');
	const end = warpedStrokeEndpoint('baseEnd', 'warpEndOffset');
	const endpoints = lineEndpointContext(start, end);
	const endpoint = positionGeometry.y
		.lessThan(/* Exact arithmetic: midpoint of the Line2 ribbon. */ 0.5)
		.select(start, end);
	for (const stroke of [front, back]) {
		stroke.maskNode = inside;
		stroke.opacityNode = ink.a;
	}
	const width = reference('userData.stageStrokeWidth', 'float', null).div(
		defaults.stageExplicitStrokePx
	);
	front.positionNode = mix(endpoint, positionLocal, width);
	back.positionNode = mix(endpoint, positionLocal, width.mul(defaults.stageHiddenStrokeWidthRatio));
	for (const stroke of [outer, crease, grid, gridBoundary, front, back])
		stroke.contextNode = endpoints;

	const all = [veil, warpVeil, outer, crease, grid, gridBoundary, front, back];
	const vertex = timedIndividualVertex(year);
	for (const material of all) material.vertexNode = vertex;
	return {
		vertex,
		veil,
		warpVeil,
		outer,
		crease,
		grid,
		gridBoundary,
		front,
		back,
		count: all.length,
		delete() {
			for (const material of all) material.dispose();
		}
	};
}
