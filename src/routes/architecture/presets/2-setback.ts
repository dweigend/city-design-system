// Setback and voids in a fixed house specimen.
// Try: change Variant or explode the storeys.

// 1 Imports
import { keepLatest } from '$lib/core/derive';
import {
	defineInput,
	type InputValues
} from '$lib/core/params';
import {
	architectureSchema,
	projectMassingCut,
	projectMassing,
	createMassingSpecimen,
	massingVariants,
	readMassingCut,
	type ArchitectureCapture
} from '$lib/scene/architecture-projection';

// 2 Variables
export const label = 'Setback';
const fit = {
	bearing: (328 * Math.PI) / 180,
	elevation: (36 * Math.PI) / 180
};
const prepare = keepLatest(createMassingSpecimen);
const project = keepLatest(
	(
		...args: [
			Input['shape'],
			Input['style'],
			number,
			(typeof massingVariants)[number]
		]
	) => {
		const [shape, style, seed, choice] = args;
		return projectMassing(
			prepare(shape, style, seed),
			choice
		);
	}
);

// 3 Inputs
export const inputs = defineInput({
	style: architectureSchema.style,
	shape: architectureSchema.shape,
	seed: architectureSchema.seed,
	variant: {
		...architectureSchema.variant,
		default: 'setback'
	},
	dissection: architectureSchema.dissection,
	gap: architectureSchema.gap,
	cut: architectureSchema.cut,
	massingFill: architectureSchema.massingFill
});
type Input = InputValues<typeof inputs>;

// 4 Visualization
export default function draw(
	input: Input,
	{ camera }: ArchitectureCapture = {}
) {
	const { shape, style, seed, variant } = input;
	const { dissection, gap, cut, massingFill } =
		input;

	// Model
	const specimen = prepare(shape, style, seed);
	const choice =
		massingVariants.find(
			({ value }) => value === variant
		) ?? massingVariants[0];
	const model = project(shape, style, seed, choice);

	// Projection
	const { points, gapM, cutY } = readMassingCut(
		specimen,
		dissection,
		gap,
		cut
	);
	const drawables = projectMassingCut(model, {
		gapM,
		cutY
	});

	// Readings
	return {
		stage: {
			label: `Massing operators · ${choice.label}`,
			display: massingFill,
			fit: { ...fit, ...camera },
			points
		},
		drawables,
		readings: model.measurements
	};
}
