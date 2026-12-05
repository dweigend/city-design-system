import { crossoverVariant } from './geo-r2';

/** Deep crossover: B's ridge sits higher and closer to A, its left slope reaches far into A's
 * opening; pale exterior concrete with darker interior shell faces for sculptural cavities. */
export const variant = crossoverVariant('04-th-15-r2-v2', 'Deep crossover, shaded hollows', {
	t: 0.55,
	a: { width: 5.0, length: 14.5, eave: 3.7, ridge: 8.0 },
	b: { y0: 3.0, y1: 17.8, xR: 5.8, xRidge: 0.3, ridge: 6.6, eave: 3.7, leftPitch: 0.55, xL: -1.9 },
	opening: { y0: 3.0, y1: 7.8, sTop: 0.85 },
	notchY: 7.8,
	xCut: 2.6,
	door: { a0: 4.4, a1: 5.9, b0: 0.3, b1: 2.7 },
	windows: [
		{ a0: 4.6, a1: 6.9, b0: 1.0, b1: 3.0 },
		{ a0: 15.8, a1: 16.8, b0: 1.0, b1: 3.0 }
	],
	floor: 0.3,
	colors: { ext: '--neutral-150', int: '--neutral-400' },
	grain: { amount: 0.012, cellM: 0.18 }
});
