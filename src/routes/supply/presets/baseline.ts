// The baseline keeps bare roofs and a concrete swale.
export default function baseline(
	input: Readonly<Record<string, string | number | boolean> & { condition: 'dry' | 'wet' }>
) {
	// Try { ...input, condition: 'wet' } to see the overflow state.
	return { kind: 'request', input } as const;
}
