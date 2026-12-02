import type { SurfaceLevel } from '$lib/domain/material';

// The same detail level applies to every material family on the board.
export default function plates(
	input: Readonly<Record<string, string | number | boolean> & { level: SurfaceLevel }>
) {
	// Try { ...input, level: 'pencil' } to inspect edges and joints.
	return { kind: 'request', input } as const;
}
