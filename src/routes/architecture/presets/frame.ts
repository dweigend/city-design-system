import { resolveInput, type InputSchema } from '$lib/core/params';

// The roofs and piers carry the frame. The west bay holds a room.
export default function frame(
	input: Readonly<Record<string, string | number | boolean>>,
	schema: InputSchema
) {
	const { sheet } = input;
	// Try sheet: 'docking' in the request below to inspect attachment collars on a different carrier.
	return { kind: 'request', input: resolveInput(schema, { ...input, sheet }) } as const;
}
