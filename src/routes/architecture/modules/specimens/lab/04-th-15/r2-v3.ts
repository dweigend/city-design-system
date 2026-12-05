import { crossoverVariant } from './geo-r2';

/** Reference proportions measured off th-15: 60° gable A at 8.1 m, B with equal eaves, a
 * 6.5 m ridge just past the party wall, the courtyard hole ending at A's back wall. */
export const variant = crossoverVariant('04-th-15-r2-v3', 'Reference proportions, open rear', {
	t: 0.5,
	a: { width: 4.8, length: 15.2, eave: 3.95, ridge: 8.1 },
	b: { y0: 3.5, y1: 18.6, xR: 5.0, xRidge: 0.5, ridge: 6.5, eave: 3.95, leftPitch: 0.5, xL: -1.5 },
	opening: { y0: 3.5, y1: 8.6, sTop: 0.75 },
	notchY: 8.6,
	xCut: 2.3,
	door: { a0: 4.6, a1: 6.2, b0: 0.3, b1: 2.6 },
	windows: [
		{ a0: 4.7, a1: 7.0, b0: 1.1, b1: 3.1 },
		{ a0: 16.3, a1: 17.2, b0: 1.2, b1: 3.1 }
	],
	floor: 0.3,
	colors: { ext: '--neutral-150' },
	grain: { amount: 0.008, cellM: 0.15 }
});
