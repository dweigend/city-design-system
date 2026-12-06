import type { GraphDoc } from '../../core/dataflow';
import { readArchitectureStudyGraph } from './registry';
import { readHouseSeed, randomHouseConfigRevision, type RandomHouse } from './random-house';
import { studyVersion } from './study-recipe';
import type { StudyResult } from './study-execution';

/** Generates the original sandbox house from the registered, replayable seed node. */
export function buildStudyHouse(seed: string): RandomHouse {
	const op = 'random-house';
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{ id: op, op, params: { version: studyVersion, configRevision: randomHouseConfigRevision } }
		],
		edges: [],
		outputs: { house: { node: op, port: 'house' } }
	};
	const result = readArchitectureStudyGraph(doc, { seed: readHouseSeed(seed) });
	if (!result.ok) throw new RangeError(result.message);
	return result.value.outputs.house as RandomHouse;
}

/** Reads a generated house's cached load case together with its addressed site. */
export function readStudyHouseRun(house: RandomHouse): StudyResult {
	return { ...house.run, site: house.site };
}
