import { crossover3Variant } from './geo-r3';

/** Calibrated to th-15: 0.5 m shell, equal eaves, a wider courtyard hole framed by a slender rear
 * rim, open clerestory, a deep but balanced cave in A and a shaded loggia in B. */
export const variant = crossover3Variant('04-th-15-r3-v3', 'Reference calibration, deep cavern', {
	t: 0.5,
	a: { width: 4.8, length: 15.0, eave: 3.9, ridge: 8.1 },
	b: { y0: 3.6, y1: 18.6, xR: 5.3, xRidge: 0.35, ridge: 6.55, eave: 3.9, leftPitch: 0.52, xL: -1.8 },
	opening: { y0: 3.6, y1: 8.3, sTop: 0.82 },
	notchY: 8.3,
	xCut: 2.9,
	door: { a0: 4.7, a1: 6.2, b0: 0.3, b1: 2.6 },
	windows: [
		{ a0: 4.9, a1: 7.1, b0: 1.1, b1: 3.0 },
		{ a0: 16.4, a1: 17.2, b0: 1.3, b1: 3.1 }
	],
	floor: 0.3,
	colors: { ext: '--neutral-150', int: '--neutral-400' },
	grain: { amount: 0.008, cellM: 0.14 },
	aBands: [
		[0, '--neutral-400'],
		[1.2, '--neutral-600'],
		[3.8, '--neutral-700'],
		[7.0, '--neutral-850']
	],
	porch: { floor: '--neutral-300', wall: '--neutral-400', deep: '--neutral-600', door: '--neutral-700' },
	skylight: '--neutral-700',
	court: '--neutral-0',
	clerestory: true,
	sun: '--neutral-100',
	rearLeftOpen: 0.7,
	strokes: {
		ext: { color: '--neutral-500', width: 0.8, opacity: 0.5 },
		int: { color: '--neutral-800', width: 0.6, opacity: 0.3 }
	}
});
