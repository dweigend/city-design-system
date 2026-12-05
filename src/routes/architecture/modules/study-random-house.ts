import { defaultPlanGrid } from '../../../config/module-study';
import { generateRandomHouse } from '../../../lib/world/architecture-graph';
import { studyAddressLimits } from './study-height';
import { createStudyPlan, studySizing } from './study-site';

/** Draws an addressed, founded house using the sandbox's regular plan and budget. */
export function generateStudyHouse(seed: string) {
	return generateRandomHouse(seed, {
		createPlan: (grid, subdivision) => createStudyPlan(grid, undefined, subdivision),
		sizing: studySizing,
		limits: studyAddressLimits,
		fallbackGrid: defaultPlanGrid
	});
}
