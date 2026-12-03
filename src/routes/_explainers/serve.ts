import { readDrawableTriangleCount } from '$lib/scene/surface';
import { defaults } from '../../config/explainers';
import type { ExplainerScene, ExplainerScenes } from './types';
import { packScene, type ExplainerReply } from './wire';

/** Counts what a scene asks of the stage. Throws RangeError when it exceeds the budget of a
 * mini view. */
export function measureScene({ layers }: ExplainerScene) {
	const drawables = Object.values(layers).flat();
	const triangles = readDrawableTriangleCount(drawables);
	if (drawables.length > defaults.explainerMaxDrawables)
		throw new RangeError(
			`An explainer scene holds at most ${defaults.explainerMaxDrawables} drawables`
		);
	if (triangles > defaults.explainerMaxTriangles)
		throw new RangeError(
			`An explainer scene holds at most ${defaults.explainerMaxTriangles} triangles`
		);
	return { drawables: drawables.length, triangles };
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
