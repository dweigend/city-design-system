// Occupied buildings follow the city ridge.
// Try: lower storeys to compare the houses.

// 1 Imports
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	cityStudyInputs,
	createCityStudy,
	projectCityStudy,
	readCityStock
} from '$lib/scene/city-volume-projection';

// 2 Variables
export const label = 'Buildings';
const stage = {
	label:
		'Occupied buildings on the city' +
		' height profile',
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
export default function* draw(input: Input) {
	// Model
	const study = prepare(input);

	// Projection
	const { city, plan, holdings } = study;
	const { columns, terrain, ground } = study;
	const stock = readCityStock(
		city,
		plan,
		holdings,
		columns,
		terrain,
		ground
	);
	// Show occupied blocks while shells are built.
	yield projectCityStudy(study, stage, {
		envelope: stock.drawables,
		peak: stock.peakHeightM
	});
	const detail = stock.readDetails();
	let result = detail.next();
	while (!result.done) result = detail.next();

	// Readings
	return projectCityStudy(study, stage, {
		envelope: result.value.drawables,
		connections: result.value.links,
		peak: stock.peakHeightM
	});
}
