import type { ExplainerScene } from './types';
import { unpackScene, type ExplainerReply } from './wire';

/** Opens the chapter worker, hands every scene or its error to `onScene` and closes the worker
 * after the last one. The worker starts by itself, so the page posts nothing. A worker that
 * stops early fails the scenes still missing. */
export function openExplainers(
	open: () => Worker,
	ids: readonly string[],
	onScene: (id: string, scene: ExplainerScene | Error) => void
) {
	const missing = new Set(ids);
	let worker: Worker | undefined;

	function close() {
		worker?.terminate();
		worker = undefined;
	}

	function settle(id: string, scene: ExplainerScene | Error) {
		if (!worker || !missing.delete(id)) return;
		if (!missing.size) close();
		onScene(id, scene);
	}

	function fail(message: string) {
		for (const id of [...missing]) settle(id, new Error(message));
		close();
	}

	try {
		const opened = open();
		worker = opened;
		opened.addEventListener('message', ({ data }: MessageEvent<ExplainerReply>) =>
			settle(data.id, data.kind === 'scene' ? unpackScene(data.scene) : new Error(data.message))
		);
		opened.addEventListener('error', (event) => {
			event.preventDefault();
			fail(event.message || 'The explainer worker stopped.');
		});
		opened.addEventListener('messageerror', () =>
			fail('The explainer worker sent an unreadable scene.')
		);
	} catch (error) {
		// Report after the caller holds the client, as a worker would.
		const message = error instanceof Error ? error.message : String(error);
		worker = undefined;
		queueMicrotask(() => {
			for (const id of missing) onScene(id, new Error(message));
			missing.clear();
		});
	}

	return {
		/** Stops the worker. Scenes that have not arrived are dropped without a call. */
		close() {
			missing.clear();
			close();
		}
	};
}
