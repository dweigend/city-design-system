import { resolveInput, type InputSchema } from '$lib/core/params';

// The comparison holds the house recipe constant across parcel rings.
export default function comparison(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { level } = input;
	// Try level: 'pencil' in the request below to expose the cell edges in each parcel.
	return { kind: 'request', input: resolveInput(schema, { ...input, level }) } as const;
}
