import { defineCurve } from '../../core/time-curve';
import { createFlowRun, createPulseTrain } from '../flow-run';
import { createScore, readScore } from './index';

/** A sixteen-second loop: a basin fills and drains once, a pump switches on twice, and the water
 * main carries three pulses per loop while the pump runs. Read six seconds in. */
export function example() {
	const basin = defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.25, value: 1, ease: 'out' },
		{ at: 0.5, value: 1, ease: 'hold' },
		{ at: 0.75, value: 0.5, ease: 'linear' }
	]);
	const pump = defineCurve([
		{ at: 0, value: 0, ease: 'hold' },
		{ at: 0.5, value: 1, ease: 'hold' }
	]);
	const main = createFlowRun({
		id: 'water-main',
		points: [
			[0, 0, 0],
			[8, 0, 0],
			[8, 6, 0]
		],
		segmentLengthM: 2
	});
	const fade = defineCurve(
		[
			{ at: 0, value: 1 },
			{ at: 1, value: 0, ease: 'linear' }
		],
		{ closed: false }
	);
	const score = createScore({
		durationS: 16,
		stillShare: 0.375,
		tracks: [
			{ id: 'basin', kind: 'cycle', label: 'Basin level', curve: basin },
			{ id: 'pump', kind: 'cycle', curve: pump, laps: 2 },
			{
				id: 'drain',
				kind: 'flow',
				run: main,
				train: createPulseTrain({ spacingM: 8, lengthM: 4, profile: fade }),
				laps: 3,
				gain: 'pump'
			}
		]
	});
	return { score, observation: readScore(score, 6) };
}
