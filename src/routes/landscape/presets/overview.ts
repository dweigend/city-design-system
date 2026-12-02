import type { ValleySettings } from '$lib/domain/valley';

// Seed selects the catchment. Sinuosity, relief and runoff control the channel, uplift and flow.
export default function overview(input: Readonly<{ seed: number } & ValleySettings>) {
	// Try { ...input, runoff: 1.5 } and compare Water share in the displayed strip.
	return { kind: 'request', input } as const;
}
