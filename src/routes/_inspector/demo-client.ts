import { defaults } from '../../config/inspector';
import { decodeOutput } from './codec';
import type { DemoMessage, DemoResult, DemoRun } from './demo-wire';

type Request = {
	job: DemoRun;
	restore?: boolean;
	signal: AbortSignal;
	resolve: (frame: DemoResult) => void;
	reject: (error: Error) => void;
};

export function openDemoWorker() {
	let connection: { worker: Worker; port: MessagePort; source: string | undefined } | undefined;
	let lastGood: DemoRun | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let active: Request | undefined;
	let pending: Request | undefined;
	const cancelled = () => new DOMException('Preset request cancelled', 'AbortError');

	function stop() {
		clearTimeout(timer);
		connection?.port.close();
		connection?.worker.terminate();
		connection = undefined;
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

	function start(source: string | undefined) {
		const worker = new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });
		const { port1: port, port2: remote } = new MessageChannel();
		connection = { worker, port, source };
		let loaded: number | undefined;
		port.onmessage = ({ data }: MessageEvent<DemoMessage>) => {
			if (worker !== connection?.worker || !active) return;
			if ('loaded' in data) {
				if (data.loaded === active.job.revision && loaded !== data.loaded) {
					loaded = data.loaded;
					watchExecution(source);
				}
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
		worker.onerror = (event) => {
			event.preventDefault();
			if (worker === connection?.worker) fail(event.message || 'The preset worker stopped.');
		};
		port.onmessageerror = () => {
			if (worker === connection?.worker) fail('The preset worker sent an unreadable frame.');
		};
		worker.postMessage(null, [remote]);
		return port;
	}

	function watchExecution(source: string | undefined) {
		clearTimeout(timer);
		const timeout =
			source === undefined ? defaults.codeLoadTimeoutMs : defaults.codeExecutionTimeoutMs;
		timer = setTimeout(() => fail('Preset execution timed out.'), timeout);
	}

	function send(request: Request) {
		if (request.signal.aborted) {
			request.reject(cancelled());
			return;
		}
		active = request;
		try {
			const { source } = request.job;
			if (connection && connection.source !== source) stop();
			const port = connection?.port ?? start(source);
			timer = setTimeout(() => fail('The preset worker did not load.'), defaults.codeLoadTimeoutMs);
			port.postMessage(request.job);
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
