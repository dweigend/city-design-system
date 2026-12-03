import type { Drawable } from '$lib/scene/surface';
import type { Frame } from './types';

function sameShape(left: Drawable['shape'], right: Drawable['shape']) {
	if (left === right) return true;
	if (left.kind !== right.kind) return false;
	if (left.kind === 'mesh' && right.kind === 'mesh')
		return (
			left.positions.length === right.positions.length &&
			left.indices.length === right.indices.length &&
			left.positions.every((value, i) => value === right.positions[i]) &&
			left.indices.every((value, i) => value === right.indices[i])
		);
	return JSON.stringify(left) === JSON.stringify(right);
}

/** Retains geometry across successive worker replies so paint-only changes reuse stage meshes. */
export function retainFrameShapes() {
	let previous = new Map<string, Drawable['shape']>();
	return <T extends Frame>(frame: T): T => {
		const drawables = frame.drawables.map((drawable) => {
			const shape = previous.get(drawable.id);
			return shape && sameShape(shape, drawable.shape) ? { ...drawable, shape } : drawable;
		});
		previous = new Map(drawables.map(({ id, shape }) => [id, shape]));
		return { ...frame, drawables };
	};
}
