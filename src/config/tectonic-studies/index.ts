import { pilotSettings } from './pilot';
import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	tectonicCellM: { value: 5, unit: 'm', meaning: 'Square carrier bay', principle: 'GRID-10' },
	siteWidthM: {
		value: 40,
		unit: 'm',
		meaning: 'Proof carrier width',
		rationale: 'Leaves circulation space around the studies.'
	},
	storeyM: { value: 3, unit: 'm', meaning: 'Nominal storey height', principle: 'FORM-12' },
	storeyVariationM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Seeded deviation from nominal height',
		rationale: 'Tests the same topology at different dimensions.'
	},
	hallStoreyM: {
		value: 7,
		unit: 'm',
		meaning: 'Storey height of circulation galleries',
		rationale: 'Accommodates the full height of the stock tube above its threshold.'
	},
	spanVariation: {
		value: 0.15,
		unit: 'ratio',
		meaning: 'Variation around nominal module dimensions',
		principle: 'FORM-12'
	},
	studyStoreyRange: {
		value: [2, 4],
		unit: 'storeys',
		meaning: 'Minimum and maximum study heights',
		rationale: 'Keeps low houses and gallery landings on the same carrier.'
	},
	...pilotSettings,
	flatBands: {
		value: [1, 1, 1],
		unit: 'storeys',
		meaning: 'Flat base, shaft and crown',
		rationale: 'One storey per tier.'
	},
	ensembleBands: {
		value: [1, 2, 1],
		unit: 'storeys',
		meaning: 'Ensemble base, shaft and crown',
		rationale: 'Short inhabited shaft with two attached wings.'
	},
	towerBands: {
		value: [2, 5, 2],
		unit: 'storeys',
		meaning: 'Tower base, shaft and crown',
		rationale: 'A clear shaft between wider podium and upper tier.'
	},
	moduleM: { value: 4, unit: 'm', meaning: 'Standard free-body extent', principle: 'FORM-12' },
	groupSpacingM: {
		value: 9,
		unit: 'm',
		meaning: 'Separation of free-body groups',
		rationale: 'Makes room for distinct circulation and load members.'
	},
	portalM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Nominal opening width and height',
		principle: 'FORM-15'
	},
	edgeMarginM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Clear solid margin around authored openings',
		principle: 'FORM-15'
	},
	recessM: {
		value: 0.7,
		unit: 'm',
		meaning: 'Nominal cut depth for a shallow recess',
		principle: 'FORM-15'
	},
	nestingStoreyM: {
		value: 4.8,
		unit: 'm',
		meaning: 'Clear storey of the nested houses',
		rationale: 'Sets the piercing room above the shell leg band.'
	},
	pocketShellOffsetM: {
		value: 2.6,
		unit: 'm',
		meaning: 'Clearance of the shell that keeps its guest inside',
		principle: 'FORM-16'
	},
	shellYawRad: {
		value: 0.12,
		unit: 'rad',
		meaning: 'Independent yaw of the outer house',
		principle: 'FORM-16'
	},
	projectionLimit: {
		value: 1.5,
		unit: 'ratio',
		meaning: 'Maximum projected depth relative to the bearing',
		principle: 'FORM-13'
	},
	shellOffsetM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Clearance from core to outer shell',
		principle: 'FORM-16'
	},
	foldedWallM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Nominal folded plate and solid-wall thickness',
		rationale: 'Preserves the calibrated thick-wall study datum.'
	},
	shellRimM: { value: 1.5, unit: 'm', meaning: 'Height of shell wall band', principle: 'FORM-16' },
	polarTwistRad: {
		value: 0.25,
		unit: 'rad',
		meaning: 'Nominal progressive twist',
		principle: 'GRID-10'
	},
	tectonicStairWidthM: {
		value: 1.6,
		unit: 'm',
		meaning: 'External stair clear width',
		principle: 'FORM-5'
	},
	stairVariationM: {
		value: 0.08,
		unit: 'm',
		meaning: 'Seeded deviation of the wrapping stair rise',
		rationale: 'Keeps flights within the available run.'
	},
	stairStoreyM: {
		value: 1.3,
		unit: 'm',
		meaning: 'Vertical pitch for the wrapping stair study',
		rationale: 'Fits a flight along each face of one bay.'
	},
	spindleStoreys: {
		value: 8,
		unit: 'storeys',
		meaning: 'Envelope height of the segmented spindle',
		principle: 'FORM-12'
	},
	stairProofStoreys: {
		value: 10,
		unit: 'storeys',
		meaning: 'Address range of the layered stair fixture',
		rationale: 'Matches the th-14 grammar height.'
	},
	silhouettePixels: {
		value: 256,
		unit: 'px',
		meaning: 'Square mask resolution of the th-14 silhouette check',
		rationale: 'Keeps the quarry measurement frame reproducible.'
	},
	projectionEpsilon: {
		value: 1e-8,
		unit: 'px²',
		meaning: 'Projected face area below pixel precision',
		rationale: 'Edge-on faces have no silhouette area.'
	},
	waterCapacityM3: {
		value: 9,
		unit: 'm³',
		meaning: 'Roof retention volume',
		rationale: 'Demonstrates passport sizing of storage geometry.'
	},
	waterFlowM3h: {
		value: 3,
		unit: 'm³/h',
		meaning: 'Water port flow rating',
		rationale: 'Provides distinct retention and throughput quantities.'
	},
	basinDepthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Water depth for a roof basin when unspecified',
		rationale: 'Makes a shallow store rather than another storey.'
	},
	basinLiningM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Minimum retaining rim and basin floor thickness',
		principle: 'FORM-15'
	}
});

export const defaults = settingValues(settings);
