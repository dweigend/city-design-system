import { defaults, shadowDirection, shadowReach } from '../../../config/stage';
import {
	attribute,
	float,
	hash,
	materialColor,
	mix,
	mx_noise_float,
	positionWorld,
	uniform,
	screenCoordinate,
	screenDPR,
	vec3
} from 'three/tsl';
import { Color, Vector2, type Node } from 'three/webgpu';
import type { Bounds3, Vec3 } from '../../core/geometry';

export function drawingPalette() {
	return {
		dark: uniform(/* Exact arithmetic: zero initially disables the palette adjustment. */ 0),
		hull: uniform(/* Exact arithmetic: zero initially disables the palette adjustment. */ 0),
		pencil: uniform(/* Exact arithmetic: zero keeps the Model hatch unchanged. */ 0),
		groundZ: uniform(/* Exact arithmetic: default ground plane at the stage origin. */ 0),
		ink: uniform(new Color())
	};
}

export const sun = defaults.stageSunXY;
/** Allowance for roundoff on level roofs and near-tangent hatch faces. */
export const flatTolerance = defaults.stageFlatFacingTolerance;
export { shadowDirection, shadowReach };

/** Direction of the stage light in world axes, per meter of descent. */
// Exact arithmetic: light descends one meter per meter of shadow reach.
export const surfaceLight = Object.freeze([
	shadowDirection[0] * shadowReach,
	shadowDirection[1] * shadowReach,
	/* Exact arithmetic: light descends one unit along Z. */ -1
] as const);
export const levels = {
	top: defaults.stageFaceLightness[0],
	lit: defaults.stageFaceLightness[1],
	shadow: defaults.stageFaceLightness[2]
};
export const grain = {
	top: defaults.stageFaceGrain[0],
	lit: defaults.stageFaceGrain[1],
	shadow: defaults.stageFaceGrain[2]
};

// Linear sRGB and Oklab conversion matrices by Björn Ottosson, in row order.
function transform(value: Node<'vec3'>, [x, y, z]: readonly [Vec3, Vec3, Vec3]) {
	return vec3(value.dot(vec3(...x)), value.dot(vec3(...y)), value.dot(vec3(...z)));
}

export function graphite(rgb: Node<'vec3'>, offset: Node<'float'>, pressure: Node<'float'>) {
	const pixel = screenCoordinate.div(screenDPR).floor();
	const sample = hash(pixel.x.add(pixel.y.mul(defaults.stageGraphiteHashStride))).sub(
		/* Exact arithmetic: center unit hash output around zero. */ 0.5
	);
	const roots = transform(
		rgb,
		/* Exact arithmetic: published linear sRGB to LMS matrix. */ [
			[0.41222147, 0.53633254, 0.05144599],
			[0.2119035, 0.68069955, 0.10739696],
			[0.08830246, 0.28171884, 0.6299787]
		]
	)
		.max(vec3(/* Exact arithmetic: minimum normalized channel. */ 0))
		.pow(vec3(/* Exact arithmetic: cube root exponent. */ 1 / 3));
	const lab = transform(
		roots,
		/* Exact arithmetic: published LMS cube root to Oklab matrix. */ [
			[0.21045426, 0.79361779, -0.00407205],
			[1.9779985, -2.42859221, 0.45059371],
			[0.02590404, 0.78277177, -0.80867577]
		]
	);
	const light = lab.x
		.add(offset)
		.clamp(
			/* Exact arithmetic: minimum lightness. */ 0,
			/* Exact arithmetic: maximum lightness. */ 1
		)
		.mul(sample.mul(pressure).add(/* Exact arithmetic: unit factor is neutral pressure. */ 1));
	const lms = transform(
		vec3(light, lab.yz),
		/* Exact arithmetic: published Oklab to LMS cube root matrix. */ [
			[1, 0.39633778, 0.21580376],
			[1, -0.10556135, -0.06385417],
			[1, -0.08948418, -1.29148555]
		]
	);
	return transform(
		lms.mul(lms).mul(lms),
		/* Exact arithmetic: published LMS to linear sRGB matrix. */ [
			[4.07674166, -3.30771159, 0.23096993],
			[-1.268438, 2.6097574, -0.3413194],
			[-0.00419609, -0.70341861, 1.7076147]
		]
	).clamp(
		vec3(/* Exact arithmetic: minimum normalized channel. */ 0),
		vec3(/* Exact arithmetic: maximum normalized channel. */ 1)
	);
}

function grainWeight(point: Node<'vec3'>) {
	const span = point.fwidth();
	return span.x
		.max(span.y)
		.max(span.z)
		.smoothstep(...defaults.stageGrainFadeCells)
		.oneMinus();
}

function surfaceGrain(cellM: Node<'float'>) {
	const point = positionWorld.div(cellM);
	const fibre = point.div(vec3(...defaults.stageGrainFibreScale));
	const aggregate = point.div(defaults.stageGrainAggregateScale);
	const fine = mx_noise_float(fibre).mul(grainWeight(fibre));
	const mineral = mx_noise_float(aggregate);
	const tail = defaults.stageGrainAggregateTail;
	const flecks = mineral
		.smoothstep(...tail)
		.sub(mineral.negate().smoothstep(...tail))
		.mul(grainWeight(aggregate), defaults.stageGrainAggregateShare);
	return fine.add(flecks);
}

function studioContact(normal: Node<'vec3'>, groundZ: Node<'float'>) {
	const contact = positionWorld.z
		.sub(groundZ)
		.smoothstep(
			/* Exact arithmetic: distance above the ground starts at zero. */ 0,
			defaults.stageContactFadeM
		)
		.oneMinus()
		.mul(normal.xy.length(), defaults.stageContactLightness);
	const soffit = normal.z
		.negate()
		.smoothstep(defaults.stageRoofNormalZ, /* Exact arithmetic: a flat soffit has unit Z. */ 1)
		.mul(defaults.stageSoffitLightness);
	return contact.add(soffit);
}

/** Material grain and contact darkening, subdued under technical Drawing hatching. */
export function studioDetail(
	palette: ReturnType<typeof drawingPalette>,
	normal: Node<'vec3'>,
	grainAmount: Node<'float'>,
	grainCell: Node<'float'>
) {
	const share = mix(
		/* Exact arithmetic: Model keeps the full material treatment. */ 1,
		defaults.stageDrawingTextureShare,
		palette.pencil
	);
	return surfaceGrain(grainCell)
		.mul(grainAmount)
		.sub(studioContact(normal, palette.groundZ))
		.mul(share);
}

/** Contact and cast shadow coverage over the footprint, in world meters. */
export function createGroundTone(bounds: Bounds3, footprint: Bounds3) {
	const lower = uniform(new Vector2());
	const upper = uniform(new Vector2());
	const reach = uniform(defaults.stageGroundShadowContactM);
	const coverage = uniform(/* Exact arithmetic: full cast shadow in Model. */ 1);
	let groundZ = bounds.min[2];

	function fit(bounds: Bounds3, footprint: Bounds3) {
		groundZ = bounds.min[2];
		lower.value.set(footprint.min[0], footprint.min[1]);
		upper.value.set(footprint.max[0], footprint.max[1]);
		reach.value = Math.max(
			defaults.stageGroundShadowContactM,
			(bounds.max[2] - groundZ) * shadowReach
		);
	}
	fit(bounds, footprint);

	// Contact follows the footprint while the interpolated rim fades along the cast outline.
	const point = positionWorld.xy;
	const zero = /* Exact arithmetic: zero distance on or inside the footprint. */ 0;
	const distance = lower.sub(point).max(point.sub(upper)).max(zero).length();
	const contact = distance.smoothstep(zero, defaults.stageGroundShadowContactM).oneMinus();
	const cast = distance.smoothstep(zero, reach).oneMinus();
	const edge = attribute('shadowEdge', 'float').smoothstep(
		/* Exact arithmetic: no coverage at the outer hull. */ 0,
		/* Exact arithmetic: full coverage at the inset core. */ 1
	);
	return {
		color: graphite(materialColor, float(zero), float(grain.shadow)),
		opacity: mix(cast, contact, defaults.stageGroundShadowContactShare).mul(edge, coverage),
		coverage,
		fit,
		get groundZ() {
			return groundZ;
		}
	};
}
