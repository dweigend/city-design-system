import type { ValleySettings } from '$lib/domain/valley';

// Seed 42 and relief 1 produce a valley with a side-lake. Sinuosity shapes the main channel.
export default function sideLake(input: Readonly<{ seed: number } & ValleySettings>) {
	// Try { ...input, runoff: 1.5 } to widen the channels and compare Water share.
	return { kind: 'request', input } as const;
}
