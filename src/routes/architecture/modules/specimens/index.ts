import type { StudySpecimen } from './specimen';
import { th14 } from './th-14';
import { th26 } from './th-26';
import { th24 } from './th-24';
import { nestSpecimens } from './lab/NEST/registry';
import { nest2Specimens } from './lab/NEST2/registry';
import { nest3Specimens } from './lab/NEST3/generate';

export {
	createSpecimenDoc,
	createSpecimenPlan,
	readSpecimenOccupancy,
	readSpecimenSite,
	readSpecimenStops,
	type SpecimenBody,
	type SpecimenFacing,
	type SpecimenStairTone,
	type SpecimenStop,
	type StudySpecimen
} from './specimen';

/** Fixed test-house examples, addressed by `/architecture/modules?specimen=<id>` (#186, #205). */
export const studySpecimens: readonly StudySpecimen[] = [th14, th26, th24];

/** The registered specimen with this id, or nothing for an unknown or missing id. */
export function readStudySpecimen(id: string | null | undefined): StudySpecimen | undefined {
	return [...studySpecimens, ...nestSpecimens, ...nest2Specimens, ...nest3Specimens].find((specimen) => specimen.id === id);
}
