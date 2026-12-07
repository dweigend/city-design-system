// One house rule across several parcel shapes.
// Try: change Style across the whole row.

// 1 Imports
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	architectureSchema,
	readHouseFigures,
	readHouseReadings,
	sheets,
	type ArchitectureCapture
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Parcel comparison';
const stage = {
	label: 'Court houses on several parcel shapes',
	fit: {
		bearing: (212 * Math.PI) / 180,
		elevation: (36 * Math.PI) / 180
	}
};

// 3 Inputs
const fields = architectureSchema;
export const inputs = defineInput({
	style: fields.style,
	shape: fields.shape,
	height: fields.height,
	width: fields.width,
	complexity: fields.complexity,
	seed: fields.seed,
	level: fields.level
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	{ camera }: ArchitectureCapture = {}
) {
	const { shape, style } = input;
	const setup = { ...input, shape, style };

	// Model and projection
	const drawables = sheets.shapes(setup);

	// Readings
	return {
		stage: {
			...stage,
			fit: { ...stage.fit, ...camera }
		},
		drawables,
		readings: readHouseReadings(
			readHouseFigures(setup)
		)
	};
}
