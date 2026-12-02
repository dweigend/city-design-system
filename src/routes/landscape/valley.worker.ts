import { readMeshBuffers } from '$lib/core/object';
import type { Frame } from '../_inspector/types';
import { shippedPresets } from './shipped-presets';
import { createValleyJob, type ValleyTiming } from './valley-job';
import type { ValleyJob, ValleyReply } from './valley-wire';

const build = createValleyJob();

function packFrame({ telemetry, ...frame }: Frame & { telemetry: ValleyTiming }) {
	const transfer = new Set<ArrayBuffer>();
	let triangles = 0;
	const drawables = frame.drawables.map(({ shape, ...style }) => {
		if (shape.kind !== 'mesh') throw new Error('Expected valley geometry to be a mesh');
		const { positions, indices } = readMeshBuffers(shape);
		triangles += indices.length / 3;
		transfer.add(positions.buffer);
		transfer.add(indices.buffer);
		const field = style.terrainField?.samples.buffer;
		if (field instanceof ArrayBuffer) transfer.add(field);
		return { ...style, shape: { kind: 'mesh' as const, positions, indices } };
	});
	return {
		frame: { ...frame, drawables, telemetry: { ...telemetry, triangles } },
		transfer: [...transfer]
	};
}

function produce(data: ValleyJob) {
	if (data.job === 'standard') return build(data.input);

	const start = performance.now();
	let generated = start;
	const output = shippedPresets[data.preset](data.input, () => (generated = performance.now()));
	if (output.kind === 'request') return build(output.input);

	return {
		...output,
		telemetry: { generationMs: generated - start, projectionMs: performance.now() - generated }
	};
}

self.onmessage = ({ data }: MessageEvent<ValleyJob>) => {
	const { revision } = data;
	try {
		const { frame, transfer } = packFrame(produce(data));
		const reply: ValleyReply = { kind: 'ready', revision, frame };
		self.postMessage(reply, { transfer });
	} catch (error) {
		const reply: ValleyReply = {
			kind: 'error',
			revision,
			message: error instanceof Error ? error.message : String(error)
		};
		self.postMessage(reply);
	}
};
