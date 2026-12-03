// A supported span carries a plug-in room.
// Try: switch to Plan to inspect the roof hosts.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
// prettier-ignore
import { createSupportedFrame }
from '$lib/domain/structure';
import {
	frameStudy,
	projectFrameStudy,
	type ArchitectureCapture
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Supported frame';
const stage = {
	label,
	fit: {
		bearing: Math.PI / 7,
		elevation: Math.PI / 6,
		fill: 0.9
	}
};
const prepare = keepLatest(() =>
	createSupportedFrame(frameStudy)
);

// 3 Inputs
export const inputs = defineInput({});

// 4 Visualization
export default function draw(
	_input: InputValues<typeof inputs>,
	{ camera }: ArchitectureCapture = {}
) {
	// Model
	const frame = prepare();

	// Projection
	const result = projectFrameStudy(frame);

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
