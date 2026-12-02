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
		if (signal.aborted) {
			resolve(failure('Evaluation cancelled'));
			return;
		}
		let worker: Worker;
		try {
			worker = new Worker(new URL('./code.worker.ts', import.meta.url), { type: 'module' });
		} catch {
			resolve(failure('Could not start the code worker'));
			return;
		}
		const channel = new MessageChannel();
		let sent = false;
		let closed = false;
		let timeout = setTimeout(
			() => close(failure('Code worker timed out before it was ready')),
			defaults.codeLoadTimeoutMs
		);

		function close(result: CodeResult) {
			if (closed) return;
			closed = true;
			clearTimeout(timeout);
			signal.removeEventListener('abort', abort);
			channel.port1.close();
			if (!sent) channel.port2.close();
			worker.terminate();
			resolve(result);
		}

		const abort = () => close(failure('Evaluation cancelled'));
		signal.addEventListener('abort', abort, { once: true });

		worker.onerror = (event) => {
			event.preventDefault();
			close(failure('The code worker stopped unexpectedly'));
		};
		worker.onmessageerror = () => close(failure('Could not read the code worker message'));
		channel.port1.onmessageerror = () => close(failure('Could not read the preset output'));
		channel.port1.onmessage = ({ data }: MessageEvent<Reply>) => {
			try {
				close(
					data.kind === 'error'
						? { ok: false, diagnostic: data.diagnostic }
						: { ok: true, output: decodeOutput(data.output) }
				);
			} catch {
				close(failure('Could not read the preset output'));
			}
		};

		worker.onmessage = ({ data }: MessageEvent<{ kind: 'ready' }>) => {
			if (sent || data?.kind !== 'ready') return;
			clearTimeout(timeout);
			timeout = setTimeout(
				() => close(failure('Code execution timed out')),
				defaults.codeExecutionTimeoutMs
			);
			try {
				worker.postMessage(evaluation, [channel.port2]);
				sent = true;
			} catch {
				close(failure('Could not send input to the code worker'));
			}
		};
	});
}
