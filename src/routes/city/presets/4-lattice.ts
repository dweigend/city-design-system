// A continuous lattice follows the skyline.
// Try: change lattice to compare carriers.

// 1 Imports
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	cityVolumeParams,
	createCityLattice,
	createCityTaper
} from '$lib/domain/city-volume';
// prettier-ignore
import {
	cityLatticesByPlan
} from '$lib/world/city-site';
import {
	cityLatticeInput,
	cityStudyInputs,
	createCityStudy,
	projectCityDistricts,
	projectCityLattice,
	projectCityStudy
} from '$lib/scene/city-volume-projection';

// 2 Variables
export const label = 'Lattice';
const stage = {
	label:
		'Continuous carrier lattice under' +
		' the stepped district envelope',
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
	runoff: fields.runoff,
	lattice: cityLatticeInput
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(input: Input) {
	const { lattice, grid, seed } = input;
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
	const choices = cityLatticesByPlan[grid];
	const carrier = createCityLattice(
		columns,
		datumZ,
		choices.includes(lattice)
			? lattice
			: choices[0],
		{
			...recipe,
			maxLevels: cityVolumeParams.storeys.max
		}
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
	const members = projectCityLattice(
		carrier,
		terrain,
		taper,
		{ datumZ, levelHeightM }
	);

	// Readings
	return projectCityStudy(study, stage, {
		envelope: envelope.drawables,
		members: members.drawables
	});
}
