import { defineCurve } from '../../core/time-curve';
import { createFlowRun, createPulseTrain, readFlow } from './index';

/** A water main of 14 m with one bend, cut into 2 m segments, carrying a 4 m pulse every 8 m.
 * The reading is taken one meter after a head left the source. */
export function example() {
	const run = createFlowRun({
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
	const train = createPulseTrain({ spacingM: 8, lengthM: 4, profile: fade });
	return { run, train, flow: readFlow(run, train, 0.125) };
}
