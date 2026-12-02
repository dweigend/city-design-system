import type { Setting } from '../setting';

export const sediments = {
	sedimentFoldReachM: {
		value: 1400,
		unit: 'm',
		bounds: { exclusiveMin: 0 },
		meaning: 'Distance per radian of the broad sediment fold',
		rationale: 'The cut crosses gently dipping beds at the scale of the valley.'
	},
	sedimentRippleReachM: {
		value: 440,
		unit: 'm',
		bounds: { exclusiveMin: 0 },
		meaning: 'Distance per radian of the secondary sediment fold',
		rationale: 'Adds a smaller undulation across the main fold.'
	},
	sedimentDipRatio: {
		value: 0.045,
		unit: 'ratio',
		bounds: { min: 0, exclusiveMax: 1 },
		meaning: 'Maximum shift of a contact as a share of its local thickness reference',
		rationale: 'Keeps adjacent contacts ordered and the dip subtle.'
	},
	sedimentReliefFollowRatio: {
		value: 0.55,
		unit: 'ratio',
		bounds: { min: 0, max: 1 },
		meaning: 'Share of the relief above the lowest point followed by the buried beds',
		rationale: 'The deeper beds are smoother than the eroded terrain above them.'
	},
	sedimentBedrockTopRatio: {
		value: 0.25,
		unit: 'ratio',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 },
		meaning: 'Top of the bedrock, as a share of the buried-bed thickness reference',
		rationale: 'Leaves a continuous base under the lighter sediment.'
	},
	sedimentLimestoneTopRatio: {
		value: 0.6,
		unit: 'ratio',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 },
		meaning: 'Top of the limestone, as a share of the buried-bed thickness reference',
		rationale: 'Leaves room for the sandstone above.'
	},
	sedimentHumusDepthRatio: {
		value: 0.085,
		unit: 'ratio',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 },
		meaning: 'Depth of the humus cap as a share of the local cut height',
		rationale: 'A shallow cap follows the surface and reads at the regional scale.'
	}
} as const satisfies Readonly<Record<string, Setting>>;
