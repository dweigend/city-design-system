// A sample plate for each cladding family.
// Try: compare detail levels on one material.

// 1 Imports
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	existing,
	paintClad
} from '$lib/scene/surface';
import {
	createSampleBoard,
	readPlateEntries,
	readPlateNames,
	readPlateReadings,
	surfaceSchema,
	type PlateSelection
} from '$lib/scene/surface-specimens';

// 2 Variables
export const label = 'Material plates';
const stand = { stand: existing.roof };

// 3 Inputs
const fields = surfaceSchema;
export const inputs = defineInput({
	level: fields.level,
	transparency: fields.transparency,
	moduleScale: fields.moduleScale,
	seed: fields.seed,
	compareLevels: fields.compareLevels
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	capture: PlateSelection & { zoom?: number } = {}
) {
	const { seed, moduleScale, level } = input;
	const { compareLevels, transparency } = input;

	// Model
	const entries = readPlateEntries(
		compareLevels,
		capture
	);
	const clad = createSampleBoard(entries, {
		seed,
		moduleScale,
		level
	});

	// Projection
	const display = transparency
		? ('transparency' as const)
		: ('normal' as const);
	const drawables = paintClad(clad, display, stand);

	// Readings
	const names = readPlateNames(entries);
	return {
		stage: {
			label: `Sample plates: ${names}`,
			fit: { zoom: capture.zoom ?? 1 },
			display
		},
		drawables,
		readings: readPlateReadings(clad, names)
	};
}
