import { defineCurve } from '../../lib/core/time-curve';

/** The day in shares of the loop: rain in the morning, sun at midday, use in the evening. */
export const dayCurves = {
	rain: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.04, value: 0, ease: 'hold' },
		{ at: 0.1, value: 1, ease: 'out' },
		{ at: 0.3, value: 1, ease: 'hold' },
		{ at: 0.38, value: 0 }
	]),
	// A planted roof fills while it rains and gives the water back over half a day.
	soak: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.06, value: 0, ease: 'hold' },
		{ at: 0.32, value: 1 },
		{ at: 0.4, value: 1, ease: 'hold' },
		{ at: 0.88, value: 0, ease: 'linear' }
	]),
	// Runoff starts late and lasts long: the roofs flatten the peak.
	runoff: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.1, value: 0, ease: 'hold' },
		{ at: 0.2, value: 1 },
		{ at: 0.5, value: 1, ease: 'hold' },
		{ at: 0.68, value: 0 }
	]),
	basin: defineCurve([
		{ at: 0, value: 0.12 },
		{ at: 0.12, value: 0.12, ease: 'hold' },
		{ at: 0.58, value: 1 },
		{ at: 0.66, value: 1, ease: 'hold' },
		{ at: 0.96, value: 0.12 }
	]),
	valve: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.64, value: 0, ease: 'hold' },
		{ at: 0.68, value: 1 },
		{ at: 0.94, value: 1, ease: 'hold' },
		{ at: 0.98, value: 0 }
	]),
	// The cistern empties through the evening and the night and refills from the basin.
	cistern: defineCurve([
		{ at: 0.1, value: 0.62, ease: 'linear' },
		{ at: 0.66, value: 0.62 },
		{ at: 0.96, value: 1 }
	]),
	demand: defineCurve([
		{ at: 0, value: 1 },
		{ at: 0.05, value: 1, ease: 'hold' },
		{ at: 0.1, value: 0 },
		{ at: 0.7, value: 0, ease: 'hold' },
		{ at: 0.78, value: 1 }
	]),
	sun: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.36, value: 0, ease: 'hold' },
		{ at: 0.5, value: 1 },
		{ at: 0.62, value: 1, ease: 'hold' },
		{ at: 0.76, value: 0 }
	]),
	// The battery charges at midday and feeds the city until the next morning.
	charge: defineCurve([
		{ at: 0.36, value: 0.18, ease: 'linear' },
		{ at: 0.74, value: 0.96 },
		{ at: 0.78, value: 0.96 }
	]),
	night: defineCurve([
		{ at: 0, value: 1 },
		{ at: 0.3, value: 1, ease: 'hold' },
		{ at: 0.38, value: 0 },
		{ at: 0.74, value: 0, ease: 'hold' },
		{ at: 0.8, value: 1 }
	]),
	breath: defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.5, value: 1 }
	])
};
