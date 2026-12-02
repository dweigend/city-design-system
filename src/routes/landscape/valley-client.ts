import type { TimedFrame } from './valley-job';
import { unpackFrame, type ValleyJob, type ValleyReply } from './valley-wire';

type Request = {
	job: ValleyJob;
	signal: AbortSignal;
	resolve: (frame: TimedFrame) => void;
	reject: (error: Error) => void;
};

export function openValleyWorker() {
	let worker: Worker | undefined;
	let active: Request | undefined;
	let pending: Request | undefined;
	const cancelled = () => new DOMException('Terrain request cancelled', 'AbortError');

	function close() {
		worker?.terminate();
		worker = undefined;
		active?.reject(cancelled());
		pending?.reject(cancelled());
		active = undefined;
		pending = undefined;
	}

	function fail(message: string) {
		worker?.terminate();
		worker = undefined;
		active?.reject(new Error(message));
		advance();
	}

	function advance() {
		const next = pending;
		pending = undefined;
		active = undefined;
		if (next) send(next);
	}

	function start() {
		const opened = new Worker(new URL('./valley.worker.ts', import.meta.url), { type: 'module' });
		opened.onmessage = ({ data }: MessageEvent<ValleyReply>) => {
			if (opened !== worker || !active || data.revision !== active.job.revision) return;
			if (pending || active.signal.aborted) active.reject(cancelled());
			else if (data.kind === 'error') active.reject(new Error(data.message));
			else active.resolve(unpackFrame(data.frame));
			advance();
		};
		opened.onerror = (event) => {
			event.preventDefault();
			if (opened === worker) fail(event.message || 'The terrain worker stopped.');
		};
		opened.onmessageerror = () => {
			if (opened === worker) fail('The terrain worker sent an unreadable frame.');
		};
		return opened;
	}

	function send(request: Request) {
		if (request.signal.aborted) {
			request.reject(cancelled());
			return;
		}
		active = request;
		try {
			worker ??= start();
			worker.postMessage(request.job);
		} catch (error) {
			fail(error instanceof Error ? error.message : String(error));
		}
	}

	return {
		request(job: ValleyJob, signal: AbortSignal) {
			return new Promise<TimedFrame>((resolve, reject) => {
				const request = { job, signal, resolve, reject };
				if (signal.aborted) reject(cancelled());
				else if (!active) send(request);
				else {
					pending?.reject(cancelled());
					pending = request;
				}
			});
		},
		close
	};
}
