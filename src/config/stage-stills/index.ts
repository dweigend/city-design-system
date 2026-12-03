import { defineSettings, settingValues } from '../setting';

/** One stage serves several stills: capture attempts and the delays around its lifetime. */
export const settings = defineSettings({
	stillsCaptureAttempts: {
		value: 2,
		unit: 'frames',
		meaning: 'Frames rendered for one still before its capture counts as blank',
		bounds: { min: 1 },
		rationale: 'One repeat covers a canvas texture that was not ready on the first frame.'
	},
	stillsReleaseDelayMs: {
		value: 4_000,
		unit: 'ms',
		meaning: 'Time the parked stage stays open after its stills leave reach',
		bounds: { min: 0 },
		rationale:
			'Keeps the device warm while the reader scrolls back and frees it soon after they move on.'
	},
	stillsHoverDelayMs: {
		value: 140,
		unit: 'ms',
		meaning: 'Time a mouse rests on a still before the stage moves into it',
		bounds: { min: 0 },
		rationale: 'A pointer that only crosses a still on its way down the page starts no scene.'
	},
	stillsGrowthTolerance: {
		value: 0.1,
		unit: 'ratio',
		meaning: 'Share by which a frame may outgrow its still before the still is taken again',
		bounds: { min: 0 },
		rationale: 'Small layout changes scale the picture; only a clearly larger frame needs pixels.'
	},
	stillsResizeSettleMs: {
		value: 250,
		unit: 'ms',
		meaning: 'Time without a size change before outgrown stills are taken again',
		bounds: { min: 0 },
		rationale: 'A window drag ends in one new capture instead of one per intermediate size.'
	},
	stillsAspectTolerance: {
		value: 0.02,
		unit: 'ratio',
		meaning: 'Largest difference between the aspect of a rendered frame and of its still frame',
		bounds: { exclusiveMin: 0 },
		rationale: 'Rejects a frame rendered before the stage took the size of the row it moved into.'
	}
});

export const defaults = settingValues(settings);
