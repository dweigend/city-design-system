// The fractured bay has its own component ID and condition.
export default function recovery(
	input: Readonly<Record<string, string | number | boolean> & { picture: 'sponge' | 'reuse' }>
) {
	// Try { ...input, step: 'reinstallation' } and compare the component readings.
	return { kind: 'request', input } as const;
}
