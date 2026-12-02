import { readSurfaceLevelName, type SurfaceLevel, type SurfaceOptions } from '$lib/domain/material';

// Two volumes share one wall pattern frame. The module scale applies to both.
export default function library(
	input: Readonly<
		Record<string, string | number | boolean> &
			Pick<Required<SurfaceOptions>, 'moduleScale' | 'seed'> & { level: SurfaceLevel }
	>
) {
	// Try moduleScale: 1.5 in the returned input and compare the body triangle count.
	const level = readSurfaceLevelName(input.level);
	return { kind: 'request', input: { ...input, level } } as const;
}
