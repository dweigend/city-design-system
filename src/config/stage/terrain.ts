import { defineSettings } from '../setting';

export const terrainSettings = defineSettings({
	stageContourInterval: {
		value: 2,
		unit: 'field units',
		meaning: 'Minor contour interval in the stage height field',
		rationale: 'Draws contours at every second field unit.'
	},
	stageIndexContourStride: {
		value: 5,
		unit: 'minor intervals',
		meaning: 'Number of minor contour intervals per index contour',
		rationale: 'Surfaces the primary contour rhythm.'
	},
	stageContourDerivativeFloor: {
		value: 0.0001,
		unit: 'field units/CSS px',
		meaning: 'Minimum slope used to recover contour stroke distance',
		rationale: 'Avoids division by zero on flats.'
	},
	stageContourFeatherPx: {
		value: 0.45,
		unit: 'CSS px',
		meaning: 'Feather on either side of a contour line half-width',
		rationale: 'Antialiases each line while keeping it crisp.'
	},
	stageContourSpacingFadePx: {
		value: [1.3, 2.6],
		unit: 'CSS px',
		meaning: 'Spacing band that fades crowded contours',
		rationale: 'Fades crowded minor lines early on steep slopes and small screens.'
	},
	stageContourSlopeFade: {
		value: [0.00035, 0.003],
		unit: 'field units/CSS px',
		meaning: 'Slope band that fades contours on flats',
		rationale: 'Keeps nearly horizontal surfaces clean.'
	},
	stageTerrainNormalFloor: {
		value: 0.0001,
		unit: 'm/m',
		meaning: 'Minimum slope used to normalize terrain facing',
		rationale: 'Prevents unstable facing near level ground.'
	},
	stageTerrainShadeSlope: {
		value: [0.02, 1.2],
		unit: 'm/m',
		meaning: 'Slope range that introduces terrain shading',
		rationale:
			'Starts gentle studio shading on mild grades and saturates it on the steepest slopes.'
	},
	stageTerrainFacingLight: {
		value: 0.05,
		unit: 'Oklab lightness',
		meaning: 'Directional contribution to terrain shading',
		rationale: 'Separates sun-facing and shaded slopes at the same grade.'
	},
	stageTerrainDarken: {
		value: 0.035,
		unit: 'Oklab lightness',
		meaning: 'Slope darkening at full steepness before facing and bank adjustments',
		rationale: 'Keeps steep ground a pale matte surface with gentle tonal shading.'
	},
	stageTerrainGrain: {
		value: 0.008,
		unit: 'ratio',
		meaning: 'Graphite grain strength on the steepest terrain',
		rationale: 'Keeps slopes a smooth matte model surface with only a trace of paper tooth.'
	},
	stageBankShadeFadeM: {
		value: [6, 76],
		unit: 'm',
		meaning: 'Distance band that fades bank shading',
		rationale: 'Confines the contact shadow to a narrow band beside the water.'
	},
	stageBankShadeStrength: {
		value: 0.045,
		unit: 'Oklab lightness',
		meaning: 'Maximum bank shading strength',
		rationale: 'Separates the accent water from adjoining terrain at the shore.'
	},
	stageDarkSteepnessLift: {
		value: 0.21,
		unit: 'Oklab lightness',
		meaning: 'Dark-theme terrain lightness added with steepness',
		rationale:
			'Reverses the relief contrast with enough headroom for pale structure and plan lines.'
	},
	stageDarkTerrainLift: {
		value: 0.05,
		unit: 'Oklab lightness',
		meaning: 'Dark-theme terrain base lightness lift',
		rationale: 'Separates level ground from the background while keeping it near black.'
	},
	stageMinorContourRadiusPx: {
		value: 0.3,
		unit: 'CSS px',
		meaning: 'Half-width of a minor contour line',
		rationale: 'Draws secondary contours as fine hairlines.'
	},
	stageIndexContourRadiusPx: {
		value: 0.5,
		unit: 'CSS px',
		meaning: 'Half-width of an index contour line',
		rationale: 'Gives the main elevations a slightly heavier hairline than minor contours.'
	},
	stageMinorContourInk: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Minor contour ink mix in the light palette',
		rationale: 'Keeps minor contours subordinate to index contours.'
	},
	stageDarkMinorContourInkShift: {
		value: -0.05,
		unit: 'ratio',
		meaning: 'Change in minor contour ink mix in the dark palette',
		rationale: 'Balances the contrast of pale dots on near-black paper.'
	},
	stageIndexContourInk: {
		value: 0.7,
		unit: 'ratio',
		meaning: 'Index contour ink mix in the light palette',
		rationale: 'Makes the main contours easy to follow.'
	},
	stageDarkIndexContourInkShift: {
		value: -0.19,
		unit: 'ratio',
		meaning: 'Change in index contour ink mix in the dark palette',
		rationale: 'Keeps primary contours pale and distinct while foreground overlays retain focus.'
	}
});
