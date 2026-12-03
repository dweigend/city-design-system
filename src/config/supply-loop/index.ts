import { defineSettings, settingValues } from '../setting';

/** Geometry and timing of the Supply chapter's day loop on the base city, at 1:1 in meters. */
export const settings = defineSettings({
	supplyDayS: {
		value: 24,
		unit: 's',
		meaning: 'Length of one day of the supply loop',
		bounds: { exclusiveMin: 0 },
		rationale: 'One second per hour: a whole day passes while the reader watches once.'
	},
	supplyStillShare: {
		value: 0.24,
		unit: 'share of day',
		meaning: 'Moment that stands for the loop when it cannot move',
		bounds: { min: 0, max: 1 },
		rationale: 'Late rain: roofs are soaked, runoff travels and the basin is half full.'
	},
	supplyConduitWidthM: {
		value: 3.2,
		unit: 'm',
		meaning: 'Side of the square profile of a lane conduit or riser',
		bounds: { exclusiveMin: 0 },
		rationale: 'Stays two pixels wide when the whole skyline is framed on a phone.'
	},
	supplyConduitLiftM: {
		value: 2,
		unit: 'm',
		meaning: 'Height of a lane conduit above the lane',
		bounds: { min: 0 },
		rationale: 'Keeps the conduit clear of the ground on sloping lanes.'
	},
	supplySystemOffsetM: {
		value: 2.4,
		unit: 'm',
		meaning: 'Sideways shift of each system from the lane centerline, in opposite directions',
		bounds: { min: 0 },
		rationale: 'Water and power run side by side on one lane without touching.'
	},
	supplyLaneSegmentM: {
		value: 5,
		unit: 'm',
		meaning: 'Target length of one conduit segment along a lane',
		bounds: { exclusiveMin: 0 },
		rationale: 'Four segments carry one pulse, so it reads as a soft front.'
	},
	supplyRiserSegmentM: {
		value: 10,
		unit: 'm',
		meaning: 'Target length of one riser segment on a tower',
		bounds: { exclusiveMin: 0 },
		rationale: 'Towers reach 270 m; longer pieces keep the part count within a phone budget.'
	},
	supplyPulseSpacingM: {
		value: 60,
		unit: 'm',
		meaning: 'Distance between two pulse heads on a conduit',
		bounds: { exclusiveMin: 0 },
		principle: 'CITY-9'
	},
	supplyPulseLengthM: {
		value: 22,
		unit: 'm',
		meaning: 'Length of one pulse from head to tail',
		bounds: { exclusiveMin: 0 },
		principle: 'CITY-9'
	},
	supplyPulseLaps: {
		value: 6,
		unit: 'laps/day',
		meaning: 'Pulse heads that leave a source in one loop',
		bounds: { min: 1 },
		rationale: 'Fifteen meters per second: a pulse crosses the city in a day-quarter.'
	},
	supplyRainHeightM: {
		value: 70,
		unit: 'm',
		meaning: 'Height above a roof at which a rain stroke starts',
		bounds: { exclusiveMin: 0 },
		principle: 'CITY-10'
	},
	supplyRainLaps: {
		value: 24,
		unit: 'laps/day',
		meaning: 'Rain strokes that leave the sky above one roof in one loop',
		bounds: { min: 1 },
		rationale: 'Rain falls faster than water travels in a conduit.'
	},
	supplyRainStaggerShare: {
		value: 0.37,
		unit: 'share of lap',
		meaning: 'Phase step between the rain strokes of neighboring roofs',
		bounds: { min: 0, max: 1 },
		principle: 'CITY-9'
	},
	supplyRoofPlateM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Thickness of a planted or solar roof plate',
		bounds: { exclusiveMin: 0 },
		principle: 'CITY-10'
	},
	supplySoakStaggerShare: {
		value: 0.03,
		unit: 'share of day',
		meaning: 'Delay between the three groups of planted roofs',
		bounds: { min: 0, max: 1 },
		principle: 'CITY-9'
	},
	supplySoakGroups: {
		value: 3,
		unit: 'groups',
		meaning: 'Groups of planted roofs that soak one after another',
		bounds: { min: 1 },
		principle: 'CITY-9'
	},
	supplyBreathLaps: {
		value: 8,
		unit: 'laps/day',
		meaning: 'Breaths of the battery surface in one loop',
		bounds: { min: 1 },
		principle: 'CITY-9'
	},
	supplyBreathGlow: {
		value: 0.5,
		unit: 'share',
		meaning: 'Strongest glow of a breath on the battery charge',
		bounds: { min: 0, max: 1 },
		principle: 'CITY-9'
	},
	supplyStoreOffsetM: {
		value: 34,
		unit: 'm',
		meaning: 'Distance of a store from the lane node it connects to, away from the city',
		bounds: { exclusiveMin: 0 },
		rationale: 'Places basin and battery on open ground beside the last houses.'
	},
	supplyStoreClearM: {
		value: 22,
		unit: 'm',
		meaning: 'Smallest distance from a store to the corner of any house',
		bounds: { min: 0 },
		rationale: 'Half the basin diagonal, so a store never stands inside a house.'
	},
	supplyBasinSizeM: {
		value: [34, 24, 5],
		unit: 'm',
		meaning: 'Width, depth and full water height of the retention basin',
		principle: 'CITY-10'
	},
	supplyCisternSizeM: {
		value: [12, 12, 34],
		unit: 'm',
		meaning: 'Width, depth and full water height of the cistern',
		principle: 'CITY-10'
	},
	supplyBatterySizeM: {
		value: [12, 12, 28],
		unit: 'm',
		meaning: 'Width, depth and full charge height of the battery',
		rationale: 'Reads beside 130 m towers without competing with them.'
	},
	supplyStoreGapM: {
		value: 6,
		unit: 'm',
		meaning: 'Open ground between basin and cistern, where the main ends',
		bounds: { min: 0 },
		rationale: 'Leaves room for the drain between the two stores.'
	},
	supplyPlateM: {
		value: 0.8,
		unit: 'm',
		meaning: 'Thickness of the ground plate and cap of a store',
		bounds: { exclusiveMin: 0 },
		rationale: 'A visible model-board edge under each store.'
	},
	supplyPostM: {
		value: 0.9,
		unit: 'm',
		meaning: 'Side of a gauge post that marks the full height of a store',
		bounds: { exclusiveMin: 0 },
		rationale: 'Thinner than a conduit, so the gauge stays behind the level it measures.'
	},
	supplyLaneSamples: {
		value: 96,
		unit: 'samples',
		meaning: 'Samples of one track drawn in a timeline lane',
		bounds: { min: 2 },
		rationale: 'Four per hour resolve every ramp of the day.'
	}
});

export const defaults = settingValues(settings);
