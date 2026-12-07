import type { InputSchema } from '$lib/core/params';
import { codeModules } from './code-modules';
import { createMeshRegistry, encodeOutput } from './codec';
import { CodeError, compileModule } from './transpile';
import type { Input } from './types';

export type Evaluation = Readonly<{ source: string; input: Input; schema: InputSchema }>;
async function evaluate({ data, ports: [port] }: MessageEvent<Evaluation>) {
	if (!port) return;
	const meshes = createMeshRegistry();
	let run: ReturnType<typeof compileModule> | undefined;
	try {
		run = compileModule(data.source, codeModules(meshes));
		const result = await run(Object.freeze(data.input));
		const { output, transfer } = encodeOutput(result, data.schema, meshes);
		port.postMessage({ kind: 'result', output }, transfer);
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Preset evaluation failed';
		const diagnostic = !run && error instanceof CodeError ? error.diagnostic : { message };
		port.postMessage({ kind: 'error', diagnostic });
	}
}
globalThis.addEventListener('message', (event: MessageEvent<Evaluation>) => void evaluate(event), {
	once: true
});
globalThis.postMessage({ kind: 'ready' });
