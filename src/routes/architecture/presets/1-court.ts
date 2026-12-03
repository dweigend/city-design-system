// Court houses share one cell occupancy rule.
// Try: change Style or open the Town sheet.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	defineChoice,
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	architectureSchema,
	readHouseFigures,
	readHouseReadings,
	readTownReadings,
	sheets,
	projectCourtHouse,
	projectTownSheet,
	createTownStage,
	type ArchitectureCapture
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Court house';
const stage = {
	label: 'Court houses of one cell rule',
	fit: {
		bearing: (212 * Math.PI) / 180,
		elevation: (36 * Math.PI) / 180
	}
};
const prepareTown = keepLatest((relief?: number) =>
	createTownStage(relief)
);

// 3 Inputs
type Sheet = keyof typeof sheets | 'one' | 'town';
const sheetKeys = [
	'one',
	'town',
	...Object.keys(sheets)
] as Sheet[];
const fields = architectureSchema;
export const inputs = defineInput({
	sheet: defineChoice({
		label: 'Sheet',
		default: 'one',
		options: sheetKeys.map((value) => ({
			value,
			label: value
		}))
	}),
	style: fields.style,
	shape: fields.shape,
	height: fields.height,
	width: fields.width,
	complexity: fields.complexity,
	seed: fields.seed,
	level: fields.level,
	block: fields.block,
	styles: fields.styles,
	detail: fields.detail
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	{ camera, relief }: ArchitectureCapture = {}
) {
	const { sheet, block, styles, detail } = input;

	// Model
	if (sheet === 'town') {
		const town = prepareTown(relief);
		const result = projectTownSheet(
			town,
			block,
			input,
			styles,
			detail
		);

		// Projection and readings
		return {
			stage: {
				label: 'Parcel houses and their lanes',
				landscape: true,
				fit: {
					...stage.fit,
					...camera,
					fill: 0.64
				},
				points: result.points
			},
			drawables: result.drawables,
			readings: readTownReadings(result)
		};
	}
	const result =
		sheet === 'one'
			? projectCourtHouse(input)
			: {
					drawables: sheets[sheet](input),
					figures: readHouseFigures(input)
				};

	// Projection and readings
	return {
		stage: {
			...stage,
			fit: { ...stage.fit, ...camera }
		},
		drawables: result.drawables,
		readings: readHouseReadings(result.figures)
	};
}
