// Lanes and holdings on the wet city plan.
// Try: change parcels to vary the settlement.

// 1 Imports
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	cityStudyInputs,
	createCityStudy,
	projectCityStudy
} from '$lib/scene/city-volume-projection';

// 2 Variables
export const label = 'Plan';
const stage = {
	label:
		'City plan showing pedestrian lanes,' +
		' bridges and holdings',
	landscape: true
} as const;
const prepare = createCityStudy();

// 3 Inputs
const fields = cityStudyInputs;
export const inputs = defineInput({
	grid: fields.grid,
	parcels: fields.parcels,
	storeys: fields.storeys,
	complexity: fields.complexity,
	seed: fields.seed,
	city: fields.city,
	sinuosity: fields.sinuosity,
	relief: fields.relief,
	runoff: fields.runoff
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(input: Input) {
	// Model
	const study = prepare(input);

	// Projection
	// Ground includes the plan and holding overlays.
	// Readings
	return projectCityStudy(study, stage, {
		peak: 0
	});
}
