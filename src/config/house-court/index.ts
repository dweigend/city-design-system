import { defineSettings, joinSettings, settingValues } from '../setting';
import { archigram, memphis, organic, shapes } from './styles';

const occupancy = defineSettings({
	additionSetbackM: {
		value: 0.55,
		unit: 'm',
		meaning: 'Extra inset of an upper addition from the exposed edges of the retained body',
		bounds: { min: 0 },
		principle: 'GROW-2'
	},
	rearDropRatio: {
		value: 0.75,
		unit: 'ratio',
		meaning:
			'Share of the storeys above the first that the rearmost cell loses at complexity 1, falling linearly from the frontage',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-1',
		rationale: 'Height steps from the street toward the rear neighbour instead of one flat ring.'
	},
	courtStepComplexityRatio: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Complexity from which built cells facing the court step down',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-1'
	},
	courtStepStoreys: {
		value: 1,
		unit: 'storeys',
		meaning: 'Storeys a court-facing cell loses above the court-step complexity',
		bounds: { min: 0 },
		principle: 'FORM-1'
	},
	jitterComplexityRatio: {
		value: 0.55,
		unit: 'ratio',
		meaning: 'Complexity from which seeded cells rise or fall by one storey',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	},
	jitterShareRatio: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Share of cells that rise or fall by one storey at complexity 1',
		bounds: { min: 0, max: 1 },
		principle: 'FORM-2'
	},
	galleryComplexityRatio: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Complexity from which upper storeys open onto a gallery around the court',
		bounds: { min: 0, max: 1 },
		principle: 'COLOR-3'
	}
});

const town = defineSettings({
	cellsPerColour: {
		value: 3,
		unit: 'count',
		meaning: 'Cells per body colour of a calm house; two cells take one colour, six take two',
		bounds: { min: 1 },
		principle: 'COLOR-4'
	},
	faceToleranceM: {
		value: 1e-6,
		unit: 'm',
		meaning: 'Distance below which a solid side lies on a cell side when deciding what hides it',
		bounds: { exclusiveMin: 0 },
		rationale: 'Far below any built feature, above roundoff at city coordinates.'
	},
	entranceStairWidthM: {
		value: 2.4,
		unit: 'm',
		meaning: 'Width of the entrance steps, centred on the entrance cell frontage',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3',
		rationale: 'Two people pass; narrow enough that the steps read as a path, not a plaza.'
	},
	entranceStepGoingM: {
		value: 0.32,
		unit: 'm',
		meaning: 'Going (tread depth) of one entrance step',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	}
});

const skin = defineSettings({
	galleryDepthM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Projection of a court gallery from its wall',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	},
	galleryThicknessM: {
		value: 0.22,
		unit: 'm',
		meaning: 'Slab thickness of a court gallery',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	},
	railingHeightM: {
		value: 1.05,
		unit: 'm',
		meaning: 'Height of the gallery and stair railing',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	},
	railingThicknessM: {
		value: 0.08,
		unit: 'm',
		meaning: 'Thickness of the gallery railing',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	},
	stairRiserM: {
		value: 0.25,
		unit: 'm',
		meaning: 'Rise of one court stair step',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	},
	courtStairWidthM: {
		value: 1.3,
		unit: 'm',
		meaning: 'Width of the court stair',
		bounds: { exclusiveMin: 0 },
		principle: 'COLOR-3'
	},
	plotThicknessM: {
		value: 0.15,
		unit: 'm',
		meaning: 'Thickness of the ground plate of every fine cell, below the parcel ground',
		bounds: { exclusiveMin: 0 },
		principle: 'GRID-7'
	},
	courtRaiseM: {
		value: 0.06,
		unit: 'm',
		meaning: 'Height of the court ground plate above the parcel ground',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-1'
	}
});

/** Numeric settings of court occupancy, access and structure. */
export const settings = joinSettings(occupancy, town, skin, memphis, archigram, organic, shapes);

/** Frozen defaults consumed by the owning module. */
export const defaults = settingValues(settings);
