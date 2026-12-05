import { crossoverVariant } from './geo-r2';

/** Clean interlocking crossover: v1's proportions and pale concrete, B's short left slope dives
 * over the party wall into the lower lip of A's roof opening; seamless slabs, no ridge beam. */
export const variant = crossoverVariant('04-th-15-r2-v1', 'Clean interlocking crossover', {
	t: 0.55,
	a: { width: 5.2, length: 14, eave: 3.4, ridge: 7.8 },
	b: { y0: 2.8, y1: 17.3, xR: 6.6, xRidge: 0.5, ridge: 6.0, eave: 3.0, leftPitch: 0.5, xL: -1.4 },
	opening: { y0: 2.8, y1: 7.2, sTop: 0.8 },
	notchY: 7.2,
	xCut: 3.2,
	door: { a0: 3.8, a1: 5.2, b0: 0.3, b1: 2.6 },
	windows: [
		{ a0: 4.4, a1: 6.6, b0: 0.8, b1: 2.4 },
		{ a0: 14.6, a1: 15.5, b0: 0.6, b1: 2.4 }
	],
	floor: 0.3,
	colors: { ext: '--neutral-150' },
	grain: { amount: 0.015, cellM: 0.18 }
});
