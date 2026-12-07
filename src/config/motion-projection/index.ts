import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	motionMaxFrameDeltaMs: {
		value: 100,
		unit: 'ms',
		meaning: 'Longest wall-clock interval by which one frame advances the playhead',
		bounds: { exclusiveMin: 0 },
		rationale:
			'A tab that returns from the background resumes where it stopped instead of skipping ahead.'
	},
	motionMaxFrameRateHz: {
		value: 60,
		unit: 'Hz',
		meaning: 'Highest rate at which the player advances the score and restyles the stage',
		bounds: { exclusiveMin: 0 },
		rationale:
			'Calm model motion gains nothing above 60 Hz; the cap halves GPU work on 120 Hz phones.'
	},
	motionFrameSlackShare: {
		value: 0.75,
		unit: 'share of frame interval',
		meaning:
			'Share of the capped frame interval after which a display callback may take the frame due at its end',
		bounds: { exclusiveMin: 0, max: 1 },
		rationale:
			'Display callbacks jitter by a millisecond or two; without slack a 60 Hz display would drop every other frame. Due times still advance by whole intervals, so the cap holds.'
	},
	flowSegmentWidthM: {
		value: 0.6,
		unit: 'm',
		meaning: 'Default side of the square profile of a projected flow segment',
		bounds: { exclusiveMin: 0 },
		principle: 'CITY-9'
	}
});

export const defaults = settingValues(settings);
