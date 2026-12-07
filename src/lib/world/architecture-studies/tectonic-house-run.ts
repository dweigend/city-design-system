import { readArchitectureStudyGraph } from './registry';
import type { HouseChoices } from './tectonic-houses';
import { createTectonicHouseDoc, type TectonicHouseOutput } from './tectonic-recipe';

export function buildTestHouse(seed: number, choices: HouseChoices) {
	const doc = createTectonicHouseDoc(choices);
	const result = readArchitectureStudyGraph(doc, { seed });
	if (!result.ok) throw new RangeError(result.message);
	const output = result.value.outputs as TectonicHouseOutput;
	return { ...output, doc };
}

export type { TestHouseParameters } from './tectonic-houses';
