import { defineSettings, settingValues } from '../setting';

/** Grid, massing and framing of the Blocks chapter's city cut-out at 1:1 in meters. */
export const settings = defineSettings({
	districtCellM: {
		value: 6,
		unit: 'm',
		meaning: 'Side of one grid cell of the cut-out',
		bounds: { exclusiveMin: 0 },
		rationale: 'Two storeys of depth per cell keep every house on whole cells.'
	},
	districtJointM: {
		value: 0.16,
		unit: 'm',
		meaning: 'Open joint between neighbouring ground tiles',
		bounds: { min: 0 },
		rationale: 'Shows the grid as fine lines without a separate overlay.'
	},
	districtTileThicknessM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Thickness of one ground tile',
		bounds: { exclusiveMin: 0 },
		rationale: 'Gives the model board a visible edge.'
	},
	districtCurbM: {
		value: 0.15,
		unit: 'm',
		meaning: 'Height of plazas and lawns above the street',
		bounds: { min: 0 },
		rationale: 'Separates streets from courts at the iso view.'
	},
	districtWaterDepthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Depth of the basin surface below the street',
		bounds: { exclusiveMin: 0 },
		rationale: 'Reads as water held in the block, not as a painted tile.'
	},
	districtStoreyM: {
		value: 3,
		unit: 'm',
		meaning: 'Storey height of the houses',
		bounds: { exclusiveMin: 0 },
		rationale: 'One metric storey for plinths, windows and heights.'
	},
	districtWallM: {
		value: 0.24,
		unit: 'm',
		meaning: 'Thickness of walls and roofs',
		bounds: { exclusiveMin: 0 },
		rationale: 'Thick enough for window reveals, thin beside a 6 m cell.'
	},
	districtWindowM: {
		value: [1.4, 1.5],
		unit: 'm',
		meaning: 'Window width and height in the upper storeys',
		bounds: { exclusiveMin: 0 },
		rationale: 'Half a storey wide keeps the facade a wall with holes, not a frame.'
	},
	districtWindowSillM: {
		value: 0.8,
		unit: 'm',
		meaning: 'Window sill above the storey floor',
		bounds: { min: 0 },
		rationale: 'Centres the window in a 3 m storey.'
	},
	districtSeed: {
		value: 73,
		unit: 'seed',
		meaning: 'Fixed seed for the grove and surface grain',
		bounds: { min: 0 },
		rationale: 'Keeps the same cut-out across material changes.'
	},
	districtPatternScale: {
		value: [0.5, 2],
		unit: 'ratio',
		meaning: 'Smallest and largest pattern scale offered',
		bounds: { exclusiveMin: 0 },
		rationale: 'From half to twice the family module stays readable on a 6 m cell.'
	},
	districtDimAmount: {
		value: 0.6,
		unit: 'ratio',
		meaning: 'Mix toward paper of surfaces outside the selected slot',
		bounds: { min: 0, max: 1 },
		rationale: 'The selected slot keeps full colour while the rest stays legible.'
	},
	districtClickSlopPx: {
		value: 6,
		unit: 'px',
		meaning: 'Largest pointer travel that still counts as a click on a surface',
		bounds: { min: 0 },
		rationale: 'A tap selects, a drag orbits.'
	},
	districtFitFill: {
		value: 0.9,
		unit: 'ratio',
		meaning: 'Fraction of the frame occupied by the cut-out',
		bounds: { min: 0, max: 1 },
		rationale: 'Leaves a margin around the board.'
	},
	districtFitBearingRad: {
		value: 0.55,
		unit: 'rad',
		meaning: 'Camera bearing of the cut-out',
		rationale: 'Shows two facades of every house.'
	},
	districtFitElevationRad: {
		value: 0.62,
		unit: 'rad',
		meaning: 'Camera elevation of the cut-out',
		rationale: 'Shows roofs, courts and facades together.'
	},
	singleFitFill: {
		value: 0.7,
		unit: 'ratio',
		meaning: 'Fraction of the frame occupied by the single element',
		bounds: { min: 0, max: 1 },
		rationale: 'Leaves room around a tall element.'
	}
});

/** Frozen Blocks cut-out settings. */
export const defaults = settingValues(settings);
