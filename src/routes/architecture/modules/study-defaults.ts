import { graphDefaults } from '$lib/world/architecture-graph';
import { parcelSubdivisionChoices } from '$lib/world/architecture-site';
import { structuralSystems } from '$lib/world/architecture-structure';
import { defaultLattice } from '../../../config/module-study';
import { createStudyDoc, type StudyParameters } from './study-graph';

/** Subdivision choices of a carrier grid, led by none. */
export const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
export const initialParameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: graphDefaults.defaultStoreys,
	basement: false,
	steps: graphDefaults.defaultGrowthSteps,
	suggestions: true,
	system: structuralSystems.ids[0]
};
export const initialDoc = createStudyDoc(initialParameters);

/** External inputs of the study pipeline and their kinds. */
export const studyInputs = (initialDoc.inputs ?? []).map(({ id, kind }) => ({
	id,
	kind: kind ?? id
}));
