import type { Family } from '$lib/domain/material';

// Stripes continue around both volumes in the same pattern coordinates.
export default function stripes(
	input: Readonly<Record<string, string | number | boolean> & { body: Family }>
) {
	// Try { ...input, body: 'perforated' } to compare a cut pattern at the same scale.
	return { kind: 'request', input } as const;
}
