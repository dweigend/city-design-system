// Districts form a stepped skyline.
// Try: lower storeys to flatten the ridge.

// 1 Imports
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	cityVolumeParams,
	createCityTaper
} from '$lib/domain/city-volume';
import {
	cityStudyInputs,
	createCityStudy,
	projectCityDistricts,
	projectCityStudy
} from '$lib/scene/city-volume-projection';

// 2 Variables
export const label = 'Districts';
const stage = {
	label:
		'Stepped district heights above the' +
		' city plan',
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
	taper: {
		...cityVolumeParams.taper,
		group: 'Settlement'
	},
	seed: fields.seed,
	city: fields.city,
	sinuosity: fields.sinuosity,
	relief: fields.relief,
	runoff: fields.runoff
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(input: Input) {
	const { seed } = input;
	// Model
	const study = prepare(input);
	const { columns, plan, terrain, recipe } = study;
	const { datumZ } = plan;
	const { levelHeightM } = recipe;
	const taper = createCityTaper(
		columns,
		datumZ,
		levelHeightM
	);

	// Projection
	const envelope = projectCityDistricts(
		columns,
		datumZ,
		terrain,
		taper,
		seed,
		undefined,
		levelHeightM
	);

	// Readings
	return projectCityStudy(study, stage, {
		envelope: envelope.drawables
	});
}
