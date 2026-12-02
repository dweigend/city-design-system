import { resolveInput, type InputSchema } from '$lib/core/params';

// The fractured bay has its own component ID and condition.
export default function recovery(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { step } = input;
	// Try step: 'reinstallation' in the request below to compare the component readings.
	return { kind: 'request', input: resolveInput(schema, { ...input, step }) } as const;
}
