import { crossover3Variant } from './geo-r3';

/** r3-v1 plus the open clerestory under B's front-left slope with a sunlit patch inside A, a
 * luminous pale shell and soft, light outlines instead of dark ink edges. */
export const variant = crossover3Variant('04-th-15-r3-v2', 'Open clerestory, soft plaster', {
	t: 0.5,
	a: { width: 4.8, length: 15.2, eave: 3.95, ridge: 8.1 },
	b: { y0: 3.5, y1: 18.6, xR: 5.2, xRidge: 0.3, ridge: 6.6, eave: 3.95, leftPitch: 0.55, xL: -1.9 },
	opening: { y0: 3.5, y1: 8.4, sTop: 0.85 },
	notchY: 8.4,
	xCut: 2.5,
	door: { a0: 4.6, a1: 6.2, b0: 0.3, b1: 2.6 },
	windows: [
		{ a0: 4.7, a1: 7.0, b0: 1.1, b1: 3.1 },
		{ a0: 16.3, a1: 17.2, b0: 1.2, b1: 3.1 }
	],
	floor: 0.3,
	colors: { ext: '--neutral-100', int: '--neutral-500' },
	grain: { amount: 0.008, cellM: 0.15 },
	aBands: [
		[0, '--neutral-500'],
		[1.6, '--neutral-700'],
		[5.5, '--neutral-850']
	],
	porch: { floor: '--neutral-400', wall: '--neutral-400', deep: '--neutral-500', door: '--neutral-700' },
	skylight: '--neutral-800',
	court: '--neutral-0',
	clerestory: true,
	sun: '--neutral-50',
	strokes: {
		ext: { color: '--neutral-400', width: 0.6, opacity: 0.25 },
		int: { color: '--neutral-700', width: 0.6, opacity: 0.2 }
	}
});
