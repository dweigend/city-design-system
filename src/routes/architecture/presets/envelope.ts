import { resolveInput, type InputSchema } from '$lib/core/params';

// Fabric spans the same six grips in both membrane states.
export default function envelope(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { sag } = input;
	// Try sag: 'flat' in the request below to compare the unlowered patch against the sagging one.
	return { kind: 'request', input: resolveInput(schema, { ...input, sag }) } as const;
}
