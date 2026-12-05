import { crossover3Variant } from './geo-r3';

/** Topology mutation: one continuous through-void. A's open gable is a dark tunnel; the skylight,
 * the clerestory under B's slope, a window through A's left wall and the wall-free courtyard behind
 * A line up so light crosses the shell along X and Y while the front cave stays deep. */
export const variant = crossover3Variant('04-th-15-r3-v4', 'Dual-chamber through-void shell', {
	t: 0.5,
	a: { width: 4.8, length: 15.2, eave: 3.95, ridge: 8.1 },
	b: { y0: 3.5, y1: 18.6, xR: 5.2, xRidge: 0.3, ridge: 6.6, eave: 3.95, leftPitch: 0.55, xL: -1.9 },
	opening: { y0: 3.5, y1: 9.2, sTop: 0.92 },
	notchY: 9.2,
	xCut: 2.8,
	door: { a0: 4.6, a1: 6.2, b0: 0.3, b1: 2.6 },
	windows: [
		{ a0: 4.7, a1: 7.0, b0: 1.1, b1: 3.1 },
		{ a0: 16.3, a1: 17.2, b0: 1.2, b1: 3.1 }
	],
	floor: 0.3,
	colors: { ext: '--neutral-150', int: '--neutral-600' },
	grain: { amount: 0.01, cellM: 0.16 },
	aBands: [
		[0, '--neutral-700'],
		[2.0, '--neutral-800'],
		[5.0, '--neutral-900']
	],
	porch: { floor: '--neutral-400', wall: '--neutral-500', deep: '--neutral-600', door: '--neutral-800' },
	skylight: '--neutral-800',
	court: '--neutral-0',
	clerestory: true,
	sun: '--neutral-100',
	rearLeftOpen: 0.75,
	leftWindow: { a0: 6.0, a1: 10.5, b0: 0.9, b1: 3.2 },
	strokes: {
		ext: { color: '--neutral-500', width: 0.7, opacity: 0.45 },
		int: { color: '--neutral-900', width: 0.6, opacity: 0.3 }
	}
});
