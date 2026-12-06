import { defineSettings, settingValues } from '../setting';

/** Form and work settings for the branching grammar and surface colonization. */
export const settings = defineSettings({
	branchingSizeRange: {
		value: [0.25, 32],
		unit: 'm',
		meaning: 'Inclusive nominal shoot length range',
		rationale:
			'Covers low shrubs through tall trees while keeping the roots within the 50 m address grid.'
	},
	branchingDefaultGenerations: {
		value: 2,
		unit: 'generations',
		meaning: 'Default number of forks after the primary axes',
		principle: 'GROW-9'
	},
	branchingMaximumGenerations: {
		value: 4,
		unit: 'generations',
		meaning: 'Maximum number of forks after the primary axes',
		rationale: 'Bounds the geometric increase in branch and mesh counts.'
	},
	treeShootInclination: {
		value: 0.08,
		unit: 'rad',
		meaning: 'Tree trunk inclination from vertical',
		rationale: 'Keeps a dominant upright trunk with a slight lean.'
	},
	shrubShootCount: {
		value: 4,
		unit: 'branches',
		meaning: 'Primary shoots from a shrub base',
		rationale: 'Makes the shrub read as a cluster of stems from ground level.'
	},
	shrubShootInclination: {
		value: 0.56,
		unit: 'rad',
		meaning: 'Shrub shoot inclination from vertical',
		rationale: 'Spreads shrub stems outward from their shared base.'
	},
	groundCoverShootCount: {
		value: 5,
		unit: 'branches',
		meaning: 'Stems opening from the base of ground cover',
		principle: 'GROW-9'
	},
	groundCoverShootInclination: {
		value: 1.48,
		unit: 'rad',
		meaning: 'Ground-cover stem inclination from vertical',
		principle: 'GROW-9'
	},
	groundCoverLengthRatio: {
		value: 0.58,
		unit: 'ratio',
		meaning: 'Primary ground-cover reach relative to nominal plant size',
		principle: 'GROW-9'
	},
	climberShootCount: {
		value: 2,
		unit: 'branches',
		meaning: 'Leader shoots arising from a climber crown',
		principle: 'GROW-9'
	},
	climberShootInclination: {
		value: 0.24,
		unit: 'rad',
		meaning: 'Climber leader inclination from vertical',
		principle: 'GROW-9'
	},
	climberRootLengthRatio: {
		value: 0.28,
		unit: 'ratio',
		meaning: 'Primary climber root length relative to leader size',
		principle: 'GROW-9'
	},
	branchingPrimaryRootCount: {
		value: 3,
		unit: 'branches',
		meaning: 'Primary roots from the plant base',
		principle: 'GROW-9'
	},
	branchingPrimaryRootLengthRatio: {
		value: 0.42,
		unit: 'ratio',
		meaning: 'Nominal primary root length relative to the primary shoot',
		rationale: 'Keeps the root system shallower than the shoot system is tall.'
	},
	branchingRootInclination: {
		value: 1.08,
		unit: 'rad',
		meaning: 'Root inclination from downward vertical',
		rationale: 'Spreads roots laterally while keeping each segment descending.'
	},
	branchingCanopyInclination: {
		value: 0.98,
		unit: 'rad',
		meaning: 'Canopy branch inclination from upward vertical',
		rationale: 'Widens the crown above the primary shoots.'
	},
	branchingChildCount: {
		value: 3,
		unit: 'branches',
		meaning: 'Offshoots after a primary axis or another offshoot',
		principle: 'GROW-9'
	},
	branchingChildLengthRatio: {
		value: 0.52,
		unit: 'ratio',
		meaning: 'Offshoot nominal length relative to its parent',
		rationale: 'Makes each successive fork finer and keeps the overall reach bounded.'
	},
	branchingPrimaryRadiusRatio: {
		value: 0.045,
		unit: 'ratio',
		meaning: 'Primary axis tube radius relative to its nominal length',
		rationale: 'Gives the main stems a legible weight and scales the same rule to the roots.'
	},
	branchingChildRadiusRatio: {
		value: 0.45,
		unit: 'ratio',
		meaning: 'Offshoot tube radius relative to its parent',
		rationale: 'Narrows the tube at each fork.'
	},
	branchingMinimumDiameter: {
		value: 0.003,
		unit: 'm',
		meaning: 'Minimum swept tube diameter',
		rationale:
			'Keeps the finest offshoot legible while fitting the shortest supported root segment.'
	},
	branchingLengthVariation: {
		value: [0.85, 1.15],
		unit: 'ratio',
		meaning: 'Multiplier range for the sampled branch length',
		rationale: 'Varies branch lengths without changing their topology.'
	},
	branchingFanWidth: {
		value: 2.4,
		unit: 'rad',
		meaning: 'Azimuth span for offshoots around their parent heading',
		rationale: 'Continues the outward direction of each branch system.'
	},
	branchingBend: {
		value: 0.24,
		unit: 'rad',
		meaning: 'Azimuth change at the midpoint of each branch polyline',
		rationale: 'Gives axes a slight bend with two non-reversing segments.'
	},
	branchingRadialSegments: {
		value: 8,
		unit: 'segments',
		meaning: 'Circular tube subdivisions around each branch',
		rationale: 'Keeps branch sections legible at model scale.'
	},
	surfaceWalkerLifetime: {
		value: 16,
		unit: 'steps',
		meaning: 'Walk steps in one attempt, including launch',
		rationale: 'Relaunches particles that wander away from an active colony.'
	},
	surfaceMaximumStepBudget: {
		value: 100000,
		unit: 'steps',
		meaning: 'Maximum launch and walk steps in a colonization run',
		rationale: 'Bounds synchronous work on dry, sheltered, or disconnected substrates.'
	},
	surfacePreferredContactCount: {
		value: 1,
		unit: 'neighbors',
		meaning: 'Occupied neighbors at which an exposed site has peak adhesion',
		rationale: 'Favors growth at the ends of strands and slows filling of crowded sites.'
	},
	surfaceContactFalloff: {
		value: 0.7,
		unit: '1 / neighbors²',
		meaning:
			'Coefficient of the rational decrease in adhesion away from the preferred contact count',
		rationale: 'Allows occasional infill while favoring a dendritic pattern in the CITY-10 model.'
	}
});

/** Numeric parameters read by the owning branching-growth module. */
export const defaults = settingValues(settings);
