import type { ValleyFrame, ValleyRequest } from './valley-job';
import { unpackFrame, type ValleyReply } from './valley-wire';

export function openValleyWorker(
	onFrame: (frame: ValleyFrame) => void,
	onError: (message: string) => void
) {
	let worker: Worker | undefined;
	let busy = false;
	let pending: ValleyRequest | undefined;

	function close() {
		worker?.terminate();
		worker = undefined;
		busy = false;
		pending = undefined;
	}

	function fail(message: string) {
		const next = pending;
		close();
		if (next) request(next);
		else onError(message);
	}

	function start() {
		const active = new Worker(new URL('./valley.worker.ts', import.meta.url), { type: 'module' });
		active.onmessage = ({ data }: MessageEvent<ValleyReply>) => {
			if (active !== worker) return;
			busy = false;
			const next = pending;
			pending = undefined;
			if (next) request(next);
			else if (data.kind === 'error') onError(data.message);
			else onFrame(unpackFrame(data.frame));
		};
		active.onerror = (event) => {
			event.preventDefault();
			if (active === worker) fail(event.message || 'The terrain worker stopped.');
		};
		active.onmessageerror = () => {
			if (active === worker) fail('The terrain worker sent an unreadable frame.');
		};
		return active;
	}

	function request(input: ValleyRequest) {
		if (busy) {
			pending = input;
			return;
		}
		try {
			worker ??= start();
			busy = true;
			worker.postMessage(input);
		} catch (error) {
			fail(error instanceof Error ? error.message : String(error));
		}
	}

	return { request, close };
}
