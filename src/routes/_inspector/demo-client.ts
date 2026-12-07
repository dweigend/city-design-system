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
type Connection = { worker: Worker; port: MessagePort; source: string | undefined };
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
	let connection: Connection | undefined;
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
	function advance() {
		clearTimeout(timer);
		const next = pending;
		active = pending = undefined;
		if (next) send(next);
	}
	function fail(message: string) {
		const restore = active?.restore ? undefined : lastGood;
		stop();
		active?.reject(new Error(message));
		advance();
		if (active || !restore) return;
		// Rewarm without disturbing the displayed frame.
		const ignore = () => undefined;
		const signal = new AbortController().signal;
		send({ job: restore, restore: true, signal, resolve: ignore, reject: ignore });
	}
	function watch(message: string, durationMs: number) {
		clearTimeout(timer);
		timer = setTimeout(fail, durationMs, message);
	}
	function start(source: string | undefined) {
		const worker = new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });
		const { port1: port, port2: remote } = new MessageChannel();
		connection = { worker, port, source };
		let loaded: number | undefined;
		const executionMs =
			source === undefined ? defaults.codeLoadTimeoutMs : defaults.codeExecutionTimeoutMs;
		port.onmessage = ({ data }: MessageEvent<DemoMessage>) => {
			if (worker !== connection?.worker || !active) return;
			const revision =
				'loaded' in data ? data.loaded : 'preview' in data ? data.preview.revision : data.revision;
			if (revision !== active.job.revision) return;
			if ('loaded' in data) {
				if (loaded !== revision) watch('Preset execution timed out.', executionMs);
				loaded = revision;
				return;
			}
			const cancelledRequest = pending || active.signal.aborted;
			if ('preview' in data) {
				watch('Preset detail timed out.', defaults.codeDetailTimeoutMs);
				if (!active.restore && !cancelledRequest && active.preview) {
					const frame = decodeFrame(data.preview);
					if (frame) active.preview(frame);
				}
				return;
			}
			if (!active.restore) {
				if (cancelledRequest) active.reject(cancelled());
				else if (!data.ok) active.resolve(data);
				else {
					const frame = decodeFrame(data);
					if (!frame) return fail('The preset worker sent an invalid frame.');
					lastGood = active.job;
					active.resolve({ ok: true, inputs: data.inputs, frame });
				}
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
		if (request.signal.aborted) return request.reject(cancelled());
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
				if (signal.aborted) return reject(cancelled());
				if (!active) return send(request);
				const cancel = pending ? undefined : active.job.revision;
				pending?.reject(cancelled());
				pending = request;
				if (cancel !== undefined) connection?.port.postMessage({ cancel } satisfies DemoCommand);
			});
		},
		close() {
			stop();
			active?.reject(cancelled());
			pending?.reject(cancelled());
			active = pending = lastGood = undefined;
		}
	};
}
