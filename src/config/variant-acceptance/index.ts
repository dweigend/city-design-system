import { defineSettings, settingValues } from '../setting';

/** Architectural acceptance and population diversity thresholds. */
export const settings = defineSettings({
	openingEdgeMarginM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Minimum clear distance from an opening to host edges and neighboring material',
		rationale: 'Keeps a readable strip of wall at a bay edge.'
	},
	positionToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Allowed error at an intended datum, bay axis or contact',
		rationale: 'Allows small fitting differences at architectural scale.'
	},
	readableOffsetM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Smallest intentional stagger between nearby parallel faces',
		rationale: 'Makes a step legible as a deliberate offset.'
	},
	geometryToleranceM: {
		value: 0.0001,
		unit: 'm',
		meaning: 'Tolerance for face planes and penetration intervals',
		rationale: 'Ignores submillimeter noise at modeled contacts.'
	},
	parallelTolerance: {
		value: 1e-8,
		unit: 'ratio',
		meaning: 'Angular degeneracy threshold expressed as the sine between unit directions',
		rationale: 'Avoids normalizing roundoff from parallel edges.'
	},
	shellRimHeightM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Minimum rim rise above the selected core',
		principle: 'FORM-16',
		rationale: 'Keeps the shell from reducing to a low parapet.'
	},
	shellRimFaceCount: {
		value: 2,
		unit: 'count',
		meaning: 'Minimum number of outward rim directions that reach the required height',
		rationale: 'Prevents one isolated tall face from satisfying the shell check.'
	},
	shellOutlineGapM: {
		value: 0.15,
		unit: 'm',
		meaning: 'Minimum clear gap between each core and the inner shell outline at figure height',
		rationale: 'Requires the shell to have a discernibly different footprint.'
	},
	shellFigureShare: {
		value: 0.2,
		unit: 'ratio',
		meaning:
			'Height above its base, as a share of each core height, at which the shell must wrap it',
		principle: 'FORM-16',
		rationale: 'A parapet that only crowns the core stops above this line and fails (NEST3 R3).'
	},
	shellIndependentShare: {
		value: 0.15,
		unit: 'ratio',
		meaning: 'Least share of the inner shell outline running in no core face direction',
		principle: 'FORM-16',
		rationale: 'Rejects a uniform offset copy of the core outline; a turn or a chamfer passes.'
	},
	shellDirectionRad: {
		value: 0.05,
		unit: 'rad',
		meaning: 'Least angle between two face directions that count as different',
		rationale: 'About three degrees, visibly turned at house scale.'
	},
	shellRimFaceWidthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Narrowest raised outer face that counts as a rim facet',
		rationale: 'The end of a thin plate reads as an edge, not as a facet.'
	},
	pierceProtrusionM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Minimum guest projection beyond the exit wall',
		principle: 'FORM-15',
		rationale: 'A pierce stays visible past the opening.'
	},
	frameYawRad: {
		value: 0.01,
		unit: 'rad',
		meaning: 'Minimum yaw change from the parent frame',
		principle: 'GRID-10',
		rationale: 'Rejects an identity rotation and roundoff around a full turn.'
	},
	cantileverSupportRatio: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Maximum unsupported end projection divided by the bearing span',
		rationale: 'Prevents a long overhang on a short bearing zone.'
	},
	silhouetteHeightStd: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Population standard deviation target for width or depth divided by height',
		rationale: 'Measures varied bulk over a seed set.'
	},
	silhouettePlanStd: {
		value: 0.25,
		unit: 'ratio',
		meaning: 'Population standard deviation target for width divided by depth',
		rationale: 'Measures varied plan proportions over a seed set.'
	},
	featureCountStd: {
		value: 1.5,
		unit: 'count',
		meaning: 'Population standard deviation target for body, opening and pierce counts',
		rationale: 'Rewards seeds that vary the number of modeled features.'
	}
});

export const defaults = settingValues(settings);
