// Stripe laminate on both library volumes.
// Try: increase Pattern scale to widen the bands.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import { paintClad } from '$lib/scene/surface';
import {
	createSampleBody,
	familyLabels,
	readBodyReadings,
	surfaceSchema
} from '$lib/scene/surface-specimens';

// 2 Variables
export const label = 'Stripe laminate';
const build = keepLatest(
	(
		body: Input['body'],
		options: {
			seed: number;
			moduleScale: number;
			level: Input['level'];
		}
	) => createSampleBody(body, options)
);

// 3 Inputs
const fields = surfaceSchema;
export const inputs = defineInput({
	body: { ...fields.body, default: 'stripe' },
	moduleScale: {
		...fields.moduleScale,
		default: 1.5
	},
	level: fields.level,
	transparency: fields.transparency,
	seed: fields.seed
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	{ bodyZoom = 1 }: { bodyZoom?: number } = {}
) {
	const { body, seed, moduleScale, level } = input;
	const { transparency } = input;

	// Model
	const clad = build(body, {
		seed,
		moduleScale,
		level
	});

	// Projection
	const display = transparency
		? ('transparency' as const)
		: ('normal' as const);
	const drawables = paintClad(clad, display);

	// Readings
	const caption = `${familyLabels[body]}`;
	const room = 'cantilevered reading room';
	const model = `${caption} library model`;
	return {
		stage: {
			label: `${model} with a ${room}`,
			fit: { zoom: bodyZoom },
			display
		},
		drawables,
		readings: readBodyReadings(clad)
	};
}
