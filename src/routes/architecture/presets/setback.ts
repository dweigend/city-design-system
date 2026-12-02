import { resolveInput, type InputSchema } from '$lib/core/params';

// Setback removes upper cells along the frontage of the same specimen.
export default function setback(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { variant } = input;
	// Try variant: 'baseline' in the request below to compare Occupied storey cells.
	return { kind: 'request', input: resolveInput(schema, { ...input, variant }) } as const;
}
