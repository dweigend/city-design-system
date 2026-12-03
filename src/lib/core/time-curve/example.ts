import { defineCurve, readCurve, readPhase } from './index';

/** A basin that fills during rain, holds its level and drains before the next lap, read every
 * three seconds of a twelve-second lap. */
export function example() {
	const basin = defineCurve([
		{ at: 0, value: 0 },
		{ at: 0.25, value: 1, ease: 'out' },
		{ at: 0.5, value: 1, ease: 'hold' },
		{ at: 0.75, value: 0.5, ease: 'linear' }
	]);
	const levels = [0, 3, 6, 9, 12].map((timeS) => readCurve(basin, readPhase(timeS, 12)));
	return { basin, levels };
}
