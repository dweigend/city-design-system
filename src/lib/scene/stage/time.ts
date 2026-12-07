import { modelViewProjection, reference, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Drawable } from '../surface';

// WebGPU storage and uniforms use float32. Finite endpoints leave room for calendar years and
// exact integer event positions, including negative positions for the geological prelude.
export const timeLimit = /* Exact arithmetic: finite float32 endpoint beyond the supported timeline. */ 1e9;

export function timeBounds(time: Drawable['time']) {
	return [Math.fround(time?.born ?? -timeLimit), Math.fround(time?.died ?? timeLimit)] as const;
}

export function visibleAt(time: Drawable['time'], year: number) {
	const [born, died] = timeBounds(time);
	return year >= born && year < died;
}

export function timedVertex(year: Node<'float'>, bounds: Node<'vec2'>) {
	const active = year.greaterThanEqual(bounds.x).and(year.lessThan(bounds.y));
	// All vertices of an inactive primitive land beyond the far clip plane, including Line2 ribbons
	// and depth-only veils. Keep W positive to avoid undefined perspective division.
	const outside = vec4(
		/* Exact arithmetic: clip-space X coordinate. */ 0,
		/* Exact arithmetic: clip-space Y coordinate. */ 0,
		/* Exact arithmetic: clip-space Z exceeds W. */ 2,
		/* Exact arithmetic: positive homogeneous W. */ 1
	);
	return active.select(modelViewProjection, outside);
}

export function timedIndividualVertex(year: Node<'float'>) {
	return timedVertex(year, reference('userData.stageTime', 'vec2', null));
}
