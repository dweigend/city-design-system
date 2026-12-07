// Valley slopes with elevation contours.
// Try: lower relief and compare the contours.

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
	readValleyKpis
} from '$lib/scene/valley-projection';

// 2 Variables
export const label = 'Relief and contours';
const stage = {
	label: 'Valley slopes and elevation contours',
	view: 'iso',
	landscape: true
} as const;
const prepare = keepLatest(Valley.createCatchment);
const project = createValleyProjector();

// 3 Inputs
export const inputs = defineInput({
	seed: createSeedInput(1201),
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
	const drawables = projection.drawables.filter(
		(_, i) => {
			const { slot } = projection.object.parts[i];
			return (
				slot !== 'water' && slot !== 'water-section'
			);
		}
	);

	// Readings
	const { reliefM } = readValleyKpis(projection);
	return {
		stage,
		drawables,
		readings: [
			{
				id: 'relief',
				label: 'Relief',
				value: reliefM,
				unit: 'm',
				precision: 0
			},
			{
				id: 'contour-interval',
				label: 'Contour interval',
				value: projection.contourStep,
				unit: 'm'
			}
		]
	};
}
