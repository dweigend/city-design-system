import { readMeshBuffers } from '../../lib/core/object';
import { createValleyJob, type ValleyFrame, type ValleyRequest } from './valley-job';
import type { ValleyReply } from './valley-wire';

const build = createValleyJob();

function packFrame(frame: ValleyFrame) {
	const transfer: ArrayBuffer[] = [];
	const drawables = frame.drawables.map(({ shape, ...style }) => {
		if (shape.kind !== 'mesh') throw new Error('Expected valley geometry to be a mesh');
		const { positions, indices } = readMeshBuffers(shape);
		transfer.push(positions.buffer, indices.buffer);
		const field = style.terrainField?.samples.buffer;
		if (field instanceof ArrayBuffer) transfer.push(field);
		return { ...style, shape: { kind: 'mesh' as const, positions, indices } };
	});
	return { frame: { ...frame, drawables }, transfer };
}

self.onmessage = ({ data }: MessageEvent<ValleyRequest>) => {
	try {
		const { frame, transfer } = packFrame(build(data));
		const reply: ValleyReply = { kind: 'ready', frame };
		self.postMessage(reply, { transfer });
	} catch (error) {
		const reply: ValleyReply = {
			kind: 'error',
			message: error instanceof Error ? error.message : String(error)
		};
		self.postMessage(reply);
	}
};
