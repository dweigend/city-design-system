import { defineInput, type InputSchema } from '$lib/core/params';
import { codeModules } from './code-modules';
import { createMeshRegistry, encodeOutput } from './codec';
import { CodeError, compileModule } from './transpile';
import type { Input } from './types';

export type Evaluation = Readonly<{
	source: string;
	input: Input;
	schema: InputSchema;
	includeSchema?: boolean;
}>;

globalThis.addEventListener(
	'message',
	({ data, ports }: MessageEvent<Evaluation>) => {
		const [port] = ports;
		if (!port) return;
		const send = port.postMessage.bind(port);
		const meshes = createMeshRegistry();
		try {
			const run = compileModule(data.source, codeModules(meshes));
			const schema = data.includeSchema ? defineInput(data.schema) : undefined;
			void evaluate();
			async function evaluate() {
				try {
					const result = await run(Object.freeze(data.input), schema);
					const { output, transfer } = encodeOutput(result, data.schema, meshes);
					send({ kind: 'result', output }, transfer);
				} catch (error) {
					send({ kind: 'error', diagnostic: { message: errorMessage(error) } });
				}
			}
		} catch (error) {
			const diagnostic =
				error instanceof CodeError ? error.diagnostic : { message: errorMessage(error) };
			send({ kind: 'error', diagnostic });
		}
	},
	{ once: true }
);

function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : 'Preset evaluation failed';
}

globalThis.postMessage({ kind: 'ready' });
