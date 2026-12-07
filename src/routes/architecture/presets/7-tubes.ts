// A raised walkway carries a hidden water main.
// Try: use Transparency to expose the pipe.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	architectureSchema,
	createTubeProjection,
	type ArchitectureCapture
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Elevated tubes';
const fit = {
	bearing: Math.PI / 7,
	elevation: Math.PI / 6,
	fill: 0.9
};
const prepare = keepLatest(createTubeProjection);

// 3 Inputs
export const inputs = defineInput({
	tubeFill: architectureSchema.tubeFill
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	{ camera }: ArchitectureCapture = {}
) {
	const { tubeFill } = input;

	// Model
	const paint = prepare();

	// Projection
	const result = paint(tubeFill);

	// Readings
	return {
		stage: {
			label,
			fit: { ...fit, ...camera },
			display: tubeFill
		},
		drawables: result.drawables,
		readings: result.measurements
	};
}
