import type { readMeshBuffers } from '../../lib/core/object';
import type { ValleyFrame } from './valley-job';

type Drawable = ValleyFrame['drawables'][number];
type MeshBuffers = ReturnType<typeof readMeshBuffers>;
type WireDrawable = Omit<Drawable, 'shape'> & { shape: { kind: 'mesh' } & MeshBuffers };
type WireFrame = Omit<ValleyFrame, 'drawables'> & { drawables: WireDrawable[] };
export type ValleyReply = { kind: 'ready'; frame: WireFrame } | { kind: 'error'; message: string };

function unpackArray(buffer: Float64Array): number[] {
	const array: number[] = [];
	for (let i = 0; i < buffer.length; i++) array.push(buffer[i]);
	return array;
}

export function unpackFrame(frame: WireFrame): ValleyFrame {
	return {
		...frame,
		drawables: frame.drawables.map(({ shape, ...style }) => ({
			...style,
			shape: {
				kind: 'mesh',
				positions: unpackArray(shape.positions),
				indices: unpackArray(shape.indices)
			}
		}))
	};
}
