// Fabric spans the same six grips in both membrane states.
export default function envelope(
	input: Readonly<Record<string, string | number | boolean> & { sag: 'flat' | 'surveyed' | 'deep' }>
) {
	// Try { ...input, sag: 'flat' } to compare the unlowered patch against the sagging one.
	return { kind: 'request', input } as const;
}
