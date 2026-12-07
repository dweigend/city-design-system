import { readDrawableTriangleCount } from '$lib/scene/surface';
import { defaults } from '../../config/explainers';
import type { ExplainerScene, ExplainerScenes } from './types';
import { packScene, type ExplainerReply } from './wire';

/** Counts what a scene asks of the stage: its drawables, their triangles and the distinct
 * terrain fields they sample. Throws RangeError when one exceeds the budget of a mini view. */
export function measureScene({ layers }: ExplainerScene) {
	const parts = Object.values(layers).flat();
	const measured = {
		drawables: parts.length,
		triangles: readDrawableTriangleCount(parts),
		fields: new Set(
			parts.flatMap(({ terrainField }) => (terrainField ? [terrainField.samples] : []))
		).size
	};
	const limits = [
		['drawables', defaults.explainerMaxDrawables],
		['triangles', defaults.explainerMaxTriangles],
		['fields', defaults.explainerMaxTerrainFields]
	] as const;
	for (const [name, limit] of limits)
		if (measured[name] > limit)
			throw new RangeError(
				`An explainer scene holds at most ${limit} ${name}, not ${measured[name]}`
			);
	return measured;
}

/** Builds the scenes one after another and posts each as soon as it exists, so the first
 * picture appears early. A scene that throws or exceeds the budget posts its own error. */
export function produceScenes(
	scenes: ExplainerScenes,
	post: (reply: ExplainerReply, transfer: Transferable[]) => void
) {
	for (const [id, build] of Object.entries(scenes)) {
		try {
			const built = build();
			measureScene(built);
			const { scene, transfer } = packScene(built);
			post({ kind: 'scene', id, scene }, transfer);
		} catch (error) {
			post(
				{ kind: 'error', id, message: error instanceof Error ? error.message : String(error) },
				[]
			);
		}
	}
}

/** Runs in a chapter worker: it starts on load, needs no request and is closed by the page
 * after its last scene. */
export function serveExplainers(scenes: ExplainerScenes) {
	produceScenes(scenes, (reply, transfer) => self.postMessage(reply, { transfer }));
}
