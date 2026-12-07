import {
	cameraProjectionMatrix,
	mix,
	normalGeometry,
	positionGeometry,
	screenDPR,
	screenSize,
	varying,
	vec3,
	vec4
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { defaults } from '../../../config/stage';

const zero = /* Exact arithmetic: absent axis component or zero-length normal. */ 0;
const one = /* Exact arithmetic: unit axis component or full blend. */ 1;

/** Projects the point onto a unit tangent in the authored, Z-up mesh space. */
export function hatchCoordinate(point: Node<'vec3'>, normal: Node<'vec3'>) {
	const up = vec3(zero, zero, one);
	const east = vec3(one, zero, zero);
	const unitNormal = normal.length().greaterThan(zero).select(normal, up).normalize();
	// Use up on walls and east near the poles. The reference stays at least 45° from
	// either normal pole, so the cross product has a nonzero length.
	const reference = unitNormal.z.abs().lessThan(unitNormal.xy.length()).select(up, east);
	const across = reference.cross(unitNormal).normalize();
	const along = unitNormal.cross(across);
	return point.dot(across.add(along).normalize());
}

/** Blends from the current pitch to twice that pitch with zero slope at each end. */
export function hatchOctaveBlend(octave: Node<'float'>) {
	return octave.fract().smoothstep(zero, one);
}

function hatchBand(phase: Node<'float'>) {
	const half = /* Exact arithmetic: half a cycle. */ 0.5;
	const distance = phase.add(half).fract().sub(half).abs();
	// A sample spanning a full cycle resolves the mean stroke coverage.
	const radius = defaults.stageHatchSoftEdge;
	const ink = distance.smoothstep(...radius).oneMinus();
	const resolved = phase.fwidth().smoothstep(half, /* Exact arithmetic: a full cycle. */ 1);
	return mix(ink, radius[0] + radius[1], resolved);
}

/** Evaluates each fixed pitch in the authored mesh space, before either fill path deforms it. */
function createObjectHatchingNode() {
	const across = varying(hatchCoordinate(positionGeometry, normalGeometry));
	// The horizontal orthographic projection coefficient is 2 / frame width. It is
	// independent of the view matrix, so a change of bearing cannot change the blend.
	const viewX = /* Exact arithmetic: unit X direction with no translation. */ [1, 0, 0, 0] as const;
	const projectedX = cameraProjectionMatrix.mul(vec4(...viewX)).x;
	const pixelsPerMeter = projectedX
		.mul(screenSize.x)
		.div(screenDPR.mul(/* Exact arithmetic: clip space is two units wide. */ 2));
	const octave = pixelsPerMeter.reciprocal().mul(defaults.stageHatchSpacingPx).log2();
	const phase = across.div(octave.floor().exp2());
	return mix(
		hatchBand(phase),
		hatchBand(phase.mul(/* Exact arithmetic: halve the frequency. */ 0.5)),
		hatchOctaveBlend(octave)
	);
}

export const objectHatching = createObjectHatchingNode();
