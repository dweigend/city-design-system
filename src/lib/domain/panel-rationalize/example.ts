import { readPanelArchetypes } from './index';

// Exact arithmetic: fixed example coordinates in meters, in facade-local XY.
const standard = /* Exact arithmetic: boundary input. */ [
	[0, 0],
	[3, 0],
	[3, 2],
	[0, 2]
] as const;
const wide = /* Exact arithmetic: boundary input. */ [
	[0, 0],
	[4, 0],
	[4, 2],
	[0, 2]
] as const;
const rotated = /* Exact arithmetic: boundary input. */ [
	[8, 2],
	[8, 5],
	[6, 5],
	[6, 2]
] as const;
/** Two profiles share one shell archetype after alignment and a wider panel forms its own. */
export function example() {
	return readPanelArchetypes([
		{ id: 'shell:C', boundary: wide },
		{ id: 'shell:B', boundary: rotated },
		{ id: 'shell:A', boundary: standard }
	]);
}

if (import.meta.main) {
	const result = example();
	if (!result.ok) throw new Error(result.code);
	console.log({ billOfMaterials: result.archetypes, assignments: [...result.assignments] });
}
