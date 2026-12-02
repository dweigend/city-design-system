import type { HouseStyleName } from '$lib/domain/house-court';

// Setback removes upper cells along the frontage of the same specimen.
export default function setback(
	input: Readonly<Record<string, string | number | boolean> & { style: HouseStyleName }>
) {
	// Try { ...input, variant: 'baseline' } and compare Occupied storey cells.
	return { kind: 'request', input } as const;
}
