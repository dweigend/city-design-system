import { resolveInput, type InputSchema } from '$lib/core/params';

// Green roofs and a planted basin accompany the wet retention case.
export default function buffered(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { measures } = input;
	// Try measures: 'baseline' in the request below to compare the Cistern reading.
	return { kind: 'request', input: resolveInput(schema, { ...input, measures }) } as const;
}
