import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	spatialSeed: {
		value: 207,
		unit: 'seed',
		meaning: 'Default seed for the spatial fields',
		rationale: 'Keeps the address-space studies reproducible.'
	},
	spatialPitchLevels: {
		value: 1,
		unit: 'levels',
		meaning: 'Base crystal or field tile pitch in units of storey height',
		rationale: 'Keeps the interior cell geometry readable at building scale.'
	},
	wideCrystalPitchLevels: {
		value: 0.5,
		unit: 'levels',
		meaning: 'Pitch in storey heights for crystals two tiles tall',
		rationale: 'Keeps whole octahedra and rhombic dodecahedra between level planes.'
	},
	minimumSpatialVolumeM3: {
		value: 0.001,
		unit: 'm³',
		meaning: 'Volume below which a spatial fragment is absorbed into a neighbor',
		rationale: 'Keeps representable volumes in the integer-liter address space.'
	},
	intersectionTolerance: {
		value: 1e-10,
		unit: 'tile',
		meaning: 'Distance allowance for clipping and interning shared vertices',
		rationale: 'Absorbs floating-point roundoff when a face is cut from opposite sides.'
	},
	voronoiSiteInset: {
		value: 0.25,
		unit: 'tile',
		meaning: 'Minimum inset of a seeded Voronoi site from its tile boundary',
		rationale: 'Spaces the sites without making the cells periodic.'
	},
	octreeRefinementShare: {
		value: 0.4,
		unit: 'ratio',
		meaning: 'Share of coarse tiles eligible for one adaptive split',
		rationale: 'Shows both leaf sizes and the interfaces between them.'
	}
});
export const spatialLatticeConfig = settingValues(settings);
