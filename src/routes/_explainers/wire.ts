import { readMeshBuffers } from '$lib/core/object';
import type { Drawable } from '$lib/scene/surface';
import type { ExplainerScene } from './types';

type MeshBuffers = ReturnType<typeof readMeshBuffers>;
type WireDrawable = Omit<Drawable, 'shape'> & {
	shape: Exclude<Drawable['shape'], { kind: 'mesh' }> | ({ kind: 'mesh' } & MeshBuffers);
};
type WireScene = { layers: Record<string, WireDrawable[]>; data?: unknown };

/** What the chapter worker posts: one message per explainer, in the order of its scenes. */
export type ExplainerReply =
	{ kind: 'scene'; id: string; scene: WireScene } | { kind: 'error'; id: string; message: string };

/** Copies meshes and terrain fields into transferable buffers. Scenes of one chapter may share
 * a field, so every message gets its own copy and the worker keeps the original. */
export function packScene({ layers, data }: ExplainerScene) {
	const transfer = new Set<ArrayBufferLike>();
	const fields = new Map<Float32Array, Float32Array>();
	const pack = ({ shape, terrainField, ...style }: Drawable): WireDrawable => {
		let field = terrainField;
		if (terrainField) {
			const samples = fields.get(terrainField.samples) ?? terrainField.samples.slice();
			fields.set(terrainField.samples, samples);
			transfer.add(samples.buffer);
			field = { ...terrainField, samples };
		}
		const packed = { ...style, ...(field ? { terrainField: field } : {}) };
		if (shape.kind !== 'mesh') return { ...packed, shape };
		const { positions, indices } = readMeshBuffers(shape);
		transfer.add(positions.buffer);
		transfer.add(indices.buffer);
		return { ...packed, shape: { kind: 'mesh', positions, indices } };
	};
	const scene: WireScene = {
		layers: Object.fromEntries(
			Object.entries(layers).map(([name, drawables]) => [name, drawables.map(pack)])
		),
		data
	};
	return { scene, transfer: [...transfer] };
}

function unpackArray(buffer: Float64Array): number[] {
	const array: number[] = [];
	for (let i = 0; i < buffer.length; i++) array.push(buffer[i]);
	return array;
}

/** Restores the plain mesh arrays that the stage reads. */
export function unpackScene({ layers, data }: WireScene): ExplainerScene {
	const unpack = ({ shape, ...style }: WireDrawable): Drawable =>
		shape.kind === 'mesh'
			? {
					...style,
					shape: {
						kind: 'mesh',
						positions: unpackArray(shape.positions),
						indices: unpackArray(shape.indices)
					}
				}
			: { ...style, shape };
	return {
		layers: Object.fromEntries(
			Object.entries(layers).map(([name, drawables]) => [name, drawables.map(unpack)])
		),
		data
	};
}
