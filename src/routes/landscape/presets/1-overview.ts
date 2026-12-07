// A river valley from one seeded catchment.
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
export const label = 'Valley overview';
const stage = {
	label: 'River valley with floodplain and slopes',
	view: 'iso',
	landscape: true
} as const;
const prepare = keepLatest(Valley.createCatchment);
const project = createValleyProjector();

// 3 Inputs
export const inputs = defineInput({
	seed: createSeedInput(1201),
	...valleyParams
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
