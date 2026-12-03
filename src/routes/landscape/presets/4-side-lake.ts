// A valley with a seeded tributary and lake.
// Try: raise runoff and compare water share.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	createSeedInput,
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	Valley,
	valleyParams
} from '$lib/domain/valley';
import {
	createValleyProjector,
	readValleyReadings
} from '$lib/scene/valley-projection';

// 2 Variables
export const label = 'Tributary and side-lake';
const stage = {
	label:
		'River valley with tributaries and a side-lake',
	view: 'plan',
	landscape: true
} as const;
const prepare = keepLatest(Valley.createCatchment);
const project = createValleyProjector();

// 3 Inputs
export const inputs = defineInput({
	seed: createSeedInput(42),
	...valleyParams,
	relief: { ...valleyParams.relief, default: 1 }
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(input: Input) {
	const { seed, sinuosity, relief, runoff } = input;

	// Model
	const catchment = prepare({
		seed,
		parameters: { sinuosity, relief }
	});
	const valley = catchment.create(runoff);

	// Projection
	const projection = project(valley);

	// Readings
	return {
		stage,
		drawables: projection.drawables,
		readings: readValleyReadings(valley, projection)
	};
}
