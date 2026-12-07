import { defineSettings, settingValues } from '../setting';
import { dressSettings, typologySettings } from './dress-typology';

/** Defaults for new house documents. */
const documentSettings = defineSettings({
	width: {
		value: 12,
		unit: 'm',
		meaning: 'Default bounding-box width of a house',
		rationale: 'Leaves room for courtyard wings around an open center',
		bounds: { exclusiveMin: 0 }
	},
	height: {
		value: 15,
		unit: 'm',
		meaning: 'Default bounding-box height of a house',
		rationale: 'Fits a two-story tower base, a shaft and a crown at standard story height',
		bounds: { exclusiveMin: 0 }
	},
	complexity: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Default complexity of a house',
		rationale: 'Starts halfway through the range of variation available to typologies',
		bounds: { min: 0, max: 1 }
	}
});

const bodySettings = defineSettings({
	bodyCollisionToleranceM: {
		value: 0.001,
		unit: 'm',
		meaning: 'Minimum interior overlap that counts as a collision',
		rationale: 'Preserves flush seams under floating-point transforms',
		bounds: { exclusiveMin: 0 }
	},
	bodyAnnexWidthRatio: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Default annex width relative to the parent or site',
		rationale: 'Fits attached wings and secondary site masses',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyRoundShareRatio: {
		value: 0.8,
		unit: 'ratio',
		meaning: 'Rounding share for explicit curved masses in a square-profile style',
		rationale: 'Keeps an authored round body visibly rounded in every style',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyRibbonThicknessRatio: {
		value: 0.15,
		unit: 'ratio',
		meaning: 'Ribbon stock depth relative to the shorter section dimension',
		rationale: 'Keeps the folded body slender at different scales',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyPoseStoryLimit: {
		value: 256,
		unit: 'count',
		meaning: 'Maximum story count for an explicitly modeled story pose',
		rationale: 'Bounds the work of placing and intersecting each story solid',
		bounds: { min: 2 }
	},
	bodySetbackM: {
		value: 0.4,
		unit: 'm',
		meaning: 'Default upper-story setback',
		rationale: 'Makes the upper step legible without exhausting ordinary wings',
		bounds: { exclusiveMin: 0 }
	},
	bodyCantileverM: {
		value: 1,
		unit: 'm',
		meaning: 'Default cantilever reach',
		rationale: 'Projects the body beyond a flush support',
		bounds: { exclusiveMin: 0 }
	},
	bodyHangM: {
		value: 0.5,
		unit: 'm',
		meaning: 'Default drop below a suspension host',
		rationale: 'Leaves a legible gap for the tie',
		bounds: { exclusiveMin: 0 }
	},
	bodyCutRimM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Minimum retained material at a cut rim',
		rationale: 'Leaves a web around an opening',
		bounds: { exclusiveMin: 0 }
	},
	bodyCutWidthRatio: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Default opening width share of its face',
		rationale: 'Keeps open cuts away from neighboring faces',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyCutHeightRatio: {
		value: 0.65,
		unit: 'ratio',
		meaning: 'Default opening height share of a story or plan depth',
		rationale: 'Reserves material above and below each opening',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyCutDepthRatio: {
		value: 0.35,
		unit: 'ratio',
		meaning: 'Default blind cut depth share of its available run',
		rationale: 'Keeps blind cuts short of the back face',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyArchSegments: {
		value: 8,
		unit: 'count',
		meaning: 'Number of chords across a cut arch',
		rationale: 'Keeps the opening convex at modest mesh cost',
		bounds: { min: 2 }
	},
	bodyShellPerforationRatio: {
		value: 0.4,
		unit: 'ratio',
		meaning: 'Width and height share of a perforated plate opening',
		rationale: 'Leaves all four sides of a plate continuous',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	},
	bodyBandHeightM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Default facade band height',
		rationale: 'Leaves daylight between horizontal courses',
		bounds: { exclusiveMin: 0 }
	},
	bodyBandPitchM: {
		value: 1,
		unit: 'm',
		meaning: 'Default vertical distance between facade bands',
		rationale: 'Keeps courses and their clips separated',
		bounds: { exclusiveMin: 0 }
	},
	bodySailThicknessM: {
		value: 0.02,
		unit: 'm',
		meaning: 'Nominal thickness of the membrane stock',
		rationale: 'Carries a material thickness with the surveyed surface',
		bounds: { exclusiveMin: 0 }
	},
	bodyRampMaxSlope: {
		value: 0.125,
		unit: 'ratio',
		meaning: 'Greatest rise per unit horizontal run for a ramp',
		rationale: 'Keeps ramp geometry distinct from stair flights',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 }
	}
});

export const settings = defineSettings({
	...documentSettings,
	...bodySettings,
	...dressSettings,
	...typologySettings
});

/** Numeric house input defaults consumed by the world document constructors. */
export const defaults = settingValues(documentSettings);

/** Tunables of the body phase. */
export const bodyDefaults = settingValues(bodySettings);

/** Physical and geometric defaults for house dress. */
export const houseDressDefaults = settingValues(dressSettings);

/** Proportions of the starter typology bodies. */
export const houseTypologyDefaults = settingValues(typologySettings);
