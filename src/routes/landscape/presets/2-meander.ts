// The main channel in a horizontal plan.
// Try: raise meander and compare river length.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	createSeedInput,
	defineInput,
	type InputValues
} from '$lib/core/params';
// prettier-ignore
import {
	measureRiver
} from '$lib/domain/river-metrics';
import {
	Valley,
	valleyParams
} from '$lib/domain/valley';
// prettier-ignore
import {
	projectMeander
} from '$lib/scene/valley-projection';

// 2 Variables
export const label = 'River meander';
const stage = {
	label: 'Isolated main river channel',
	view: 'plan',
	landscape: true
} as const;
const prepare = keepLatest(Valley.createCatchment);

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
	const drawables = projectMeander(valley);

	// Readings
	const { sinuosity: measured, riverLength } =
		measureRiver(valley.course);
	return {
		stage,
		drawables,
		readings: [
			{
				id: 'sinuosity',
				label: 'Measured sinuosity',
				value: measured,
				precision: 3
			},
			{
				id: 'river-length',
				label: 'River length',
				value: riverLength / 1000,
				unit: 'km',
				precision: 3
			}
		]
	};
}
