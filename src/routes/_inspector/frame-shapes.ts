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

/** Retains equivalent geometry and framing points across successive worker replies. */
export function retainFrameShapes() {
	let points: NonNullable<Frame['stage']>['points'];
	let previous = new Map<string, Drawable['shape']>();
	return <T extends Frame>(frame: T): T => {
		const drawables = frame.drawables.map((drawable) => {
			const shape = previous.get(drawable.id);
			return shape && sameShape(shape, drawable.shape) ? { ...drawable, shape } : drawable;
		});
		previous = new Map(drawables.map(({ id, shape }) => [id, shape]));
		const next = frame.stage?.points;
		const old = points;
		const samePoints =
			next &&
			old &&
			next.length === old.length &&
			next.every(([x, y, z], i) => x === old[i][0] && y === old[i][1] && z === old[i][2]);
		points = samePoints ? old : next;
		return {
			...frame,
			drawables,
			...(samePoints && frame.stage ? { stage: { ...frame.stage, points } } : {})
		};
	};
}
