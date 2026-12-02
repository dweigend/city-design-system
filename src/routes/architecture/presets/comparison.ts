import type { DisplayLevel } from '$lib/scene/focus';

// The comparison holds the house recipe constant across parcel rings.
export default function comparison(
	input: Readonly<Record<string, string | number | boolean> & { level: DisplayLevel }>
) {
	// Try { ...input, level: 'pencil' } to expose the cell edges in each parcel.
	return { kind: 'request', input } as const;
}
