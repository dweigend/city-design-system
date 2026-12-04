import { cpus, release } from 'node:os';
import { readBaseCity, type BaseCity } from '../src/routes/_base-city/base-city';
import { readCityPaths } from '../src/routes/paths/city-paths';
import { buildSupplyLoop } from '../src/routes/supply/day-loop';

// Run with heavy-slot --exclusive -- bun scripts/perf-city-movement.ts [seed].
const warmups = 2;
const repeats = 5;
const seed = process.argv[2];

function median(values: readonly number[]) {
	return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}

function measure(route: string, build: (base: BaseCity) => unknown) {
	const wallMs: number[] = [];
	const cpuMs: number[] = [];
	const fingerprints = new Set<string>();
	let city: { seed: number; houses: number } | undefined;
	for (let i = 0; i < warmups + repeats; i++) {
		// Prepare the same base as SSR before timing the chapter-specific build.
		const base = readBaseCity(seed);
		city ??= { seed: base.seed, houses: base.houses.length };
		const startCPU = process.cpuUsage();
		const start = performance.now();
		const result = build(base);
		const wall = performance.now() - start;
		const { user, system } = process.cpuUsage(startCPU);
		if (i >= warmups) {
			wallMs.push(wall);
			cpuMs.push((user + system) / 1000);
		}
		fingerprints.add(new Bun.CryptoHasher('sha256').update(JSON.stringify(result)).digest('hex'));
	}
	if (fingerprints.size !== 1) throw new Error('Movement output changed between runs for ' + route);
	return {
		route,
		...city,
		wallMs,
		cpuMs,
		medianWallMs: median(wallMs),
		medianCpuMs: median(cpuMs),
		sha256: [...fingerprints][0]
	};
}

console.log({ cpu: cpus()[0]?.model, kernel: release(), bun: Bun.version, warmups, repeats });
console.log(measure('/paths', readCityPaths));
console.log(measure('/supply', buildSupplyLoop));
