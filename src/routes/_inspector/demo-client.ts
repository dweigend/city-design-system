import { defaults } from '../../config/inspector';
import { decodeOutput } from './codec';
import type {
	DemoCommand,
	DemoFrame,
	DemoFrameReply,
	DemoMessage,
	DemoResult,
	DemoRun
} from './demo-wire';

type Request = {
	job: DemoRun;
	restore?: boolean;
	signal: AbortSignal;
	resolve: (frame: DemoResult) => void;
	preview?: (frame: DemoFrame) => void;
	reject: (error: Error) => void;
};

function decodeFrame({ frame: wire, stage, timing }: DemoFrameReply): DemoFrame | undefined {
	const frame = decodeOutput(wire);
	if (frame.kind === 'frame') return { ...frame, stage, timing };
}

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
			// Rewarm without disturbing the displayed frame.
			const ignore = () => undefined;
			send({
				job: restore,
				restore: true,
				signal: new AbortController().signal,
				resolve: ignore,
				reject: ignore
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

	function watch(message: string, durationMs: number) {
		clearTimeout(timer);
		timer = setTimeout(() => fail(message), durationMs);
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
					const timeout =
						source === undefined ? defaults.codeLoadTimeoutMs : defaults.codeExecutionTimeoutMs;
					watch('Preset execution timed out.', timeout);
				}
				return;
			}
			if ('preview' in data) {
				if (data.preview.revision !== active.job.revision) return;
				watch('Preset detail timed out.', defaults.codeDetailTimeoutMs);
				if (active.restore || pending || active.signal.aborted || !active.preview) return;
				const frame = decodeFrame(data.preview);
				if (frame) active.preview(frame);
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
				const frame = decodeFrame(data);
				if (!frame) {
					fail('The preset worker sent an invalid frame.');
					return;
				}
				lastGood = active.job;
				active.resolve({ ok: true, inputs: data.inputs, frame });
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
			watch('The preset worker did not load.', defaults.codeLoadTimeoutMs);
			port.postMessage(request.job);
		} catch (error) {
			fail(error instanceof Error ? error.message : String(error));
		}
	}

	return {
		request(job: DemoRun, signal: AbortSignal, preview?: (frame: DemoFrame) => void) {
			return new Promise<DemoResult>((resolve, reject) => {
				const request = { job, signal, resolve, reject, preview };
				if (signal.aborted) reject(cancelled());
				else if (!active) send(request);
				else {
					const supersedesActive = !pending;
					pending?.reject(cancelled());
					pending = request;
					if (supersedesActive) {
						const command: DemoCommand = { cancel: active.job.revision };
						connection?.port.postMessage(command);
					}
				}
			});
		},
		close
	};
}
