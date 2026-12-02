import { resolveInput, type InputSchema } from '$lib/core/params';

// The baseline keeps bare roofs and a concrete swale.
export default function baseline(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { condition } = input;
	// Try condition: 'wet' in the request below to see the overflow state.
	return { kind: 'request', input: resolveInput(schema, { ...input, condition }) } as const;
}
