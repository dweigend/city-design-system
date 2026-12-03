import { defaults } from '../../config/inspector';
import { decodeOutput } from './codec';
import type { DemoReply, DemoResult, DemoRun } from './demo-wire';

type Request = {
	job: DemoRun;
	restore?: boolean;
	signal: AbortSignal;
	resolve: (frame: DemoResult) => void;
	reject: (error: Error) => void;
};

export function openDemoWorker() {
	let worker: Worker | undefined;
	let edited = false;
	let lastGood: DemoRun | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let active: Request | undefined;
	let pending: Request | undefined;
	const cancelled = () => new DOMException('Preset request cancelled', 'AbortError');

	function stop() {
		clearTimeout(timer);
		worker?.terminate();
		worker = undefined;
		edited = false;
	}

	function close() {
		stop();
		active?.reject(cancelled());
		pending?.reject(cancelled());
		active = undefined;
		pending = undefined;
		lastGood = undefined;
	}

	function fail(message: string) {
		const restore = active?.restore ? undefined : lastGood;
		stop();
		active?.reject(new Error(message));
		advance();
		if (!active && restore) {
			// Rewarm after a crash or watchdog expiry. The session keeps its displayed frame.
			send({
				job: restore,
				restore: true,
				signal: new AbortController().signal,
				resolve: () => undefined,
				reject: () => undefined
			});
		}
	}

	function advance() {
		clearTimeout(timer);
		const next = pending;
		pending = undefined;
		active = undefined;
		if (next) send(next);
	}

	function start() {
		const opened = new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });
		let ready = false;
		opened.onmessage = ({ data }: MessageEvent<DemoReply | { ready: true }>) => {
			if (opened !== worker || !active) return;
			if ('ready' in data) {
				if (!ready) watchExecution();
				ready = true;
				return;
			}
			if (data.revision !== active.job.revision) return;
			if (active.restore) {
				advance();
				return;
			}
			if (pending || active.signal.aborted) active.reject(cancelled());
			else if (!data.ok) active.resolve(data);
			else {
				const frame = decodeOutput(data.frame);
				if (frame.kind !== 'frame') {
					fail('The preset worker sent an invalid frame.');
					return;
				}
				lastGood = active.job;
				active.resolve({
					ok: true,
					inputs: data.inputs,
					frame: {
						...frame,
						stage: data.stage,
						timing: data.timing
					}
				});
			}
			advance();
		};
		opened.onerror = (event) => {
			event.preventDefault();
			if (opened === worker) fail(event.message || 'The preset worker stopped.');
		};
		opened.onmessageerror = () => {
			if (opened === worker) fail('The preset worker sent an unreadable frame.');
		};
		return opened;
	}

	function watchExecution() {
		clearTimeout(timer);
		timer = setTimeout(() => fail('Preset execution timed out.'), defaults.codeExecutionTimeoutMs);
	}

	function send(request: Request) {
		if (request.signal.aborted) {
			request.reject(cancelled());
			return;
		}
		active = request;
		try {
			if (edited && request.job.source === undefined) stop();
			const cold = !worker;
			worker ??= start();
			edited ||= request.job.source !== undefined;
			worker.postMessage(request.job);
			if (cold) {
				timer = setTimeout(
					() => fail('The preset worker did not load.'),
					defaults.codeLoadTimeoutMs
				);
			} else watchExecution();
		} catch (error) {
			fail(error instanceof Error ? error.message : String(error));
		}
	}

	return {
		request(job: DemoRun, signal: AbortSignal) {
			return new Promise<DemoResult>((resolve, reject) => {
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
