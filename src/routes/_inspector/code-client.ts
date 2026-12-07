import type { Diagnostic } from '$lib/ui/code-editor';
import { defaults } from '../../config/inspector';
import { decodeOutput, type WireOutput } from './codec';
import type { Evaluation } from './code.worker';
import type { CodeResult } from './types';
type Reply = { kind: 'result'; output: WireOutput } | { kind: 'error'; diagnostic: Diagnostic };

const failure = (message: string): CodeResult => ({ ok: false, diagnostic: { message } });

/**
 * Runs one locally authored preset in a fresh worker. The watchdog isolates compute
 * and the private result port isolates replies. Authored source has worker-origin privileges.
 */
export function runCode(evaluation: Evaluation, signal: AbortSignal): Promise<CodeResult> {
	return new Promise((resolve) => {
		if (signal.aborted) return resolve(failure('Evaluation cancelled'));
		let worker: Worker;
		try {
			worker = new Worker(new URL('./code.worker.ts', import.meta.url), { type: 'module' });
		} catch {
			return resolve(failure('Could not start the code worker'));
		}
		const { port1: port, port2: reply } = new MessageChannel();
		let sent = false;
		let closed = false;
		let timeout: ReturnType<typeof setTimeout>;
		function watch(message: string, duration: number) {
			clearTimeout(timeout);
			timeout = setTimeout(close, duration, message);
		}
		watch('Code worker timed out before it was ready', defaults.codeLoadTimeoutMs);
		function close(result: CodeResult | string) {
			if (closed) return;
			closed = true;
			clearTimeout(timeout);
			signal.removeEventListener('abort', abort);
			port.close();
			if (!sent) reply.close();
			worker.terminate();
			resolve(typeof result === 'string' ? failure(result) : result);
		}
		const abort = () => close('Evaluation cancelled');
		signal.addEventListener('abort', abort, { once: true });

		worker.onerror = (event) => {
			event.preventDefault();
			close('The code worker stopped unexpectedly');
		};
		worker.onmessageerror = () => close('Could not read the code worker message');
		const unreadable = () => close('Could not read the preset output');
		port.onmessageerror = unreadable;
		port.onmessage = ({ data }: MessageEvent<Reply>) => {
			try {
				if (data.kind === 'error') close({ ok: false, diagnostic: data.diagnostic });
				else close({ ok: true, output: decodeOutput(data.output) });
			} catch {
				unreadable();
			}
		};

		worker.onmessage = ({ data }: MessageEvent<{ kind: 'ready' }>) => {
			if (sent || data?.kind !== 'ready') return;
			watch('Code execution timed out', defaults.codeExecutionTimeoutMs);
			try {
				worker.postMessage(evaluation, [reply]);
				sent = true;
			} catch {
				close('Could not send input to the code worker');
			}
		};
	});
}
