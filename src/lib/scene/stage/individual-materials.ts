import { MeshBasicNodeMaterial, type DataTexture, type Node } from 'three/webgpu';
import {
	dFdx,
	dFdy,
	hash,
	mix,
	positionGeometry,
	positionLocal,
	reference,
	screenCoordinate,
	screenDPR,
	texture,
	uniform,
	vec2
} from 'three/tsl';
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
	const terrainVeils = new Set<MeshBasicNodeMaterial>();
	const vertex = timedIndividualVertex(year);
	for (const material of all) material.vertexNode = vertex;
	return {
		vertex,
		veil,
		warpVeil,
		terrainVeil(position: Node<'vec3'>) {
			const material = new MeshBasicNodeMaterial({ colorWrite: false });
			material.maskNode = inside;
			material.vertexNode = vertex;
			material.positionNode = position;
			terrainVeils.add(material);
			material.addEventListener('dispose', () => terrainVeils.delete(material));
			return material;
		},
		outer,
		crease,
		grid,
		gridBoundary,
		front,
		back,
		get count() {
			return all.length + terrainVeils.size;
		},
		delete() {
			for (const material of all) material.dispose();
		}
	};
}

export function terrainFieldColor(
	point: Node<'vec2'>,
	size: Node<'vec2'>,
	base: DataTexture,
	epoch: DataTexture | undefined,
	blend: Node<'float'>
) {
	const cell = point.floor();
	const fraction = point.fract();
	const inverse = fraction.oneMinus();
	const a = inverse
		.mul(inverse, inverse)
		.div(/* Exact arithmetic: cubic B-spline denominator. */ 6);
	const b = fraction
		.mul(
			fraction,
			fraction
				.mul(/* Exact arithmetic: cubic B-spline cubic coefficient. */ 3)
				.sub(/* Exact arithmetic: cubic B-spline quadratic coefficient. */ 6)
		)
		.add(/* Exact arithmetic: cubic B-spline constant coefficient. */ 4)
		.div(/* Exact arithmetic: cubic B-spline denominator. */ 6);
	const d = fraction
		.mul(fraction, fraction)
		.div(/* Exact arithmetic: cubic B-spline denominator. */ 6);
	const c = a.add(b).add(d).oneMinus();
	const first = a.add(b);
	const last = c.add(d);
	// Pair adjacent cubic B-spline weights so each pair needs one bilinear sample.
	const low = cell
		.sub(/* Exact arithmetic: center of the lower texel pair. */ 0.5)
		.add(b.div(first))
		.div(size);
	const high = cell
		.add(/* Exact arithmetic: center of the upper texel pair. */ 1.5)
		.add(d.div(last))
		.div(size);
	const sample = (image: DataTexture) => {
		const top = texture(image, low)
			.mul(first.x)
			.add(texture(image, vec2(high.x, low.y)).mul(last.x));
		const bottom = texture(image, vec2(low.x, high.y))
			.mul(first.x)
			.add(texture(image, high).mul(last.x));
		return top.mul(first.y).add(bottom.mul(last.y));
	};
	return epoch ? mix(sample(base), sample(epoch), blend) : sample(base);
}

export function terrainContour(
	height: Node<'float'>,
	interval: number,
	radius: number,
	dotSpacing: number
) {
	const dx = dFdx(height).abs();
	const dy = dFdy(height).abs();
	const slope = vec2(dx, dy).length().mul(screenDPR);
	const perPixel = slope.max(defaults.stageContourDerivativeFloor);
	const level = height.div(interval).round();
	const across = height.sub(level.mul(interval)).abs().div(perPixel);
	const pixel = screenCoordinate.div(screenDPR);
	const stagger = hash(level.add(defaults.stageContourStaggerKey));
	const dots = pixel
		.div(dotSpacing)
		.add(stagger)
		.fract()
		.sub(/* Exact arithmetic: center the normalized phase around zero. */ 0.5)
		.mul(dotSpacing);
	const fromX = vec2(across, dots.x)
		.length()
		.smoothstep(
			radius - defaults.stageContourDotFeatherPx,
			radius + defaults.stageContourDotFeatherPx
		)
		.oneMinus();
	const fromY = vec2(across, dots.y)
		.length()
		.smoothstep(
			radius - defaults.stageContourDotFeatherPx,
			radius + defaults.stageContourDotFeatherPx
		)
		.oneMinus();
	const tangent = dx
		.div(dx.add(dy).max(defaults.stageContourDerivativeFloor))
		.smoothstep(...defaults.stageContourTangentBlend);
	const linked = mix(fromX, fromY, tangent);
	const spacing = perPixel.reciprocal().mul(interval);
	return linked
		.mul(spacing.smoothstep(...defaults.stageContourSpacingFadePx))
		.mul(slope.smoothstep(...defaults.stageContourSlopeFade));
}
