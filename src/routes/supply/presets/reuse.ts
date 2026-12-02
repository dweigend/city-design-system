// The tracked bay keeps its component ID across the four reuse operations.
export default function reuse(
	input: Readonly<
		Record<string, string | number | boolean> & {
			step: 'deconstruction' | 'storage' | 'transport' | 'reinstallation' | 'rejected';
		}
	>
) {
	// Try { ...input, step: 'transport' } to inspect the rail cradle.
	return { kind: 'request', input } as const;
}
