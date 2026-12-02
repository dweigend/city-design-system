// Green roofs and a planted basin accompany the wet retention case.
export default function buffered(
	input: Readonly<Record<string, string | number | boolean> & { measures: 'sponge' | 'baseline' }>
) {
	// Try { ...input, measures: 'baseline' } and compare the Cistern reading.
	return { kind: 'request', input } as const;
}
