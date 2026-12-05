import type { StudySpecimen } from './specimen';
import { th14 } from './th-14';
import { th26 } from './th-26';
import { th24 } from './th-24';
import { wfc1Th14Specimens } from './lab/WFC1-th-14/specimens';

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
export const studySpecimens: readonly StudySpecimen[] = [th14, th26, th24, ...wfc1Th14Specimens];

/** The registered specimen with this id, or nothing for an unknown or missing id. */
export function readStudySpecimen(id: string | null | undefined): StudySpecimen | undefined {
	return studySpecimens.find((specimen) => specimen.id === id);
}
