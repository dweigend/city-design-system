import type { StudySpecimen } from './specimen';
import { th14 } from './th-14';
import { th26 } from './th-26';
import { th24 } from './th-24';
import { th15Assemblies, th15Finals, th15Segments } from './lab/05-th-15';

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
export const studySpecimens: readonly StudySpecimen[] = [
	th14,
	th26,
	th24,
	...th15Segments,
	...th15Assemblies,
	...th15Finals
];

/** The registered specimen with this id, or nothing for an unknown or missing id. */
export function readStudySpecimen(id: string | null | undefined): StudySpecimen | undefined {
	return studySpecimens.find((specimen) => specimen.id === id);
}
