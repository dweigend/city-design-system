import { resolveInput, type InputSchema } from '$lib/core/params';

// The tracked bay keeps its component ID across the four reuse operations.
export default function reuse(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { step } = input;
	// Try step: 'transport' in the request below to inspect the rail cradle.
	return { kind: 'request', input: resolveInput(schema, { ...input, step }) } as const;
}
