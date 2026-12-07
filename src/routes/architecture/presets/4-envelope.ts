// A membrane spans surveyed canopy grips.
// Try: set Zero sag and compare the canopy.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
// prettier-ignore
import { createTensionPatch }
from '$lib/domain/envelope';
import {
	architectureSchema,
	canopySurvey,
	projectEnvelopeStudy,
	type ArchitectureCapture
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Spanned envelope';
const stage = {
	label,
	fit: {
		bearing: Math.PI / 9,
		elevation: Math.PI / 5,
		fill: 0.9
	}
};
const sagRatio = {
	flat: 0,
	surveyed: undefined,
	deep: 0.28
};
const prepare = keepLatest((sagRatio?: number) =>
	createTensionPatch({ ...canopySurvey, sagRatio })
);

// 3 Inputs
export const inputs = defineInput({
	sag: architectureSchema.sag
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	{ camera }: ArchitectureCapture = {}
) {
	const { sag } = input;

	// Model
	const patch = prepare(sagRatio[sag]);

	// Projection
	const result = projectEnvelopeStudy(patch);

	// Readings
	return {
		stage: {
			...stage,
			fit: { ...stage.fit, ...camera }
		},
		drawables: result.drawables,
		readings: result.measurements
	};
}
