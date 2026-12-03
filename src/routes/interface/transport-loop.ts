import { defineCurve, readCurve } from '../../lib/core/time-curve';

/** Length in seconds of the rain loop shown in the transport specimen. */
export const loopS = 12;

const laneSamples = 48;
const tracks = [
	{
		id: 'rain',
		label: 'Rain',
		tone: '--cat-health',
		curve: defineCurve([
			{ at: 0, value: 0 },
			{ at: 0.1, value: 1, ease: 'out' },
			{ at: 0.35, value: 1, ease: 'hold' },
			{ at: 0.45, value: 0 }
		])
	},
	{
		id: 'basin',
		label: 'Basin',
		tone: '--cat-health-3',
		curve: defineCurve([
			{ at: 0.05, value: 0 },
			{ at: 0.45, value: 1 },
			{ at: 0.55, value: 1, ease: 'hold' },
			{ at: 0.95, value: 0 }
		])
	}
] as const;

/** The rain falls and the basin follows: two tracks sampled across the loop. */
export const loopLanes = tracks.map(({ curve, ...lane }) => ({
	...lane,
	values: Array.from({ length: laneSamples + 1 }, (_, sample) =>
		readCurve(curve, sample / laneSamples)
	)
}));
