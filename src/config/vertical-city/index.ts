import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	maxSpanM: {
		value: 42,
		unit: 'm',
		meaning: 'Maximum unsupported building-to-building span',
		principle: 'CITY-17'
	},
	minSpanM: {
		value: 1,
		unit: 'm',
		meaning: 'Minimum room for a span between separate faces',
		rationale: 'Treat coincident faces as docking.'
	},
	maxGradeRatio: {
		value: 0.083,
		unit: 'ratio',
		meaning: 'Maximum pedestrian span rise over run',
		principle: 'CITY-17'
	},
	minNormalDot: {
		value: 0.94,
		unit: 'ratio',
		meaning: 'Minimum alignment of the run with both docking planes',
		rationale: 'Keep the landing and pipe penetration within their apertures.'
	},
	skywalkMinNormalDot: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Minimum entrance alignment for a pedestrian span',
		rationale: 'Allow approaches up to 60 degrees oblique when the full section fits both openings'
	},
	skywalkMinimumHeightM: {
		value: 28,
		unit: 'm',
		meaning: 'Lowest pedestrian span above the building base in a compact city',
		rationale: 'Place inter-tower links above the public ground and low podiums'
	},
	skywalkSurveyHeightM: {
		value: 56,
		unit: 'm',
		meaning: 'Highest band above the base offered by a compact-city skywalk survey',
		rationale: 'Find walkable transfers in the lower part of the towers'
	},
	neighborLimit: {
		value: 32,
		unit: 'ports',
		meaning: 'Maximum proposals per port',
		rationale: 'Bound candidate generation in dense occupied stock.'
	},
	toleranceM: {
		value: 0.00001,
		unit: 'm',
		meaning: 'Contact and distance ranking granularity',
		rationale: 'Stable comparisons under rigid motion and roundoff.'
	},
	walkingWidthM: {
		value: 1.4,
		unit: 'm',
		meaning: 'Clear skywalk deck width',
		principle: 'CITY-17'
	},
	headroomM: {
		value: 2.1,
		unit: 'm',
		meaning: 'Clear height above deck and stair treads',
		principle: 'CITY-17'
	},
	deckM: { value: 0.16, unit: 'm', meaning: 'Deck and floor slab thickness', principle: 'CITY-17' },
	wallM: {
		value: 0.14,
		unit: 'm',
		meaning: 'Wall thickness beside the clear deck and facade void',
		principle: 'CITY-17'
	},
	pipeDiameterM: { value: 0.28, unit: 'm', meaning: 'Outside pipe diameter', principle: 'CITY-17' },
	pipeClearanceM: {
		value: 0.08,
		unit: 'm',
		meaning: 'Free service clearance outside the pipe body',
		rationale: 'Keep adjacent conduits and wall edges clear.'
	},
	pipeOffsetM: {
		value: 1.35,
		unit: 'm',
		meaning: 'Side offset for the water and energy risers',
		rationale: 'Separate each riser from the pedestrian landing.'
	},
	pipeHeightM: {
		value: 1.15,
		unit: 'm',
		meaning: 'Service terminal elevation above its occupied floor',
		rationale: 'Use the same datum as the landing.'
	},
	coreStairWidthM: {
		value: 1,
		unit: 'm',
		meaning: 'Clear width of the dedicated stair run',
		principle: 'CITY-17'
	},
	coreStairRunRatio: {
		value: 1.55,
		unit: 'ratio',
		meaning: 'Minimum stair run per unit rise',
		rationale: 'Preserve treads on each complete band.'
	},
	landingDepthM: {
		value: 1.1,
		unit: 'm',
		meaning: 'Clear landing at each end of the run',
		principle: 'CITY-17'
	},
	terrainSlopeBoundRatio: {
		value: 2,
		unit: 'm/m',
		meaning: 'Terrain grade envelope for vertical connections',
		rationale: 'Bound terrain and water surface elevation between probes.'
	},
	approachProbeM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Maximum side of an entrance corridor survey cell',
		rationale: 'Keep slope and water clearance margins below the entrance step allowance.'
	},
	terrainProbeM: {
		value: 2,
		unit: 'm',
		meaning: 'Maximum distance between terrain sections',
		rationale: 'Use the terrain upper envelope on shorter sweeps.'
	},
	approachLiftM: {
		value: 0.22,
		unit: 'm',
		meaning: 'Maximum step at a direct ground approach',
		rationale: 'Require a continuous route to an occupied entrance.'
	}
});

export const defaults = settingValues(settings);
