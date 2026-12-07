import { defineSettings } from '../setting';

export const skin = defineSettings({
	fieldPlaneToleranceM: {
		value: 1e-8,
		unit: 'm',
		meaning: 'Maximum projection roundoff at a planar dress face or rectangular opening corner',
		bounds: { exclusiveMin: 0 },
		rationale:
			'Keeps rectangular cuts valid under rigid rotation without replacing polygonal holes.'
	},
	parapetHeightM: {
		value: 0.45,
		unit: 'm',
		meaning: 'Height of the parapet rim above a flat roof',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-13',
		rationale: 'A rim that reads at block distance and still lets the flat roof tone show.'
	},
	rimWidthM: {
		value: 0.3,
		unit: 'm',
		meaning: 'Width of the parapet rim, inside the wall line',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-13'
	},
	entranceCanopySizeM: {
		value: [2.6, 1.3, 0.22],
		unit: 'm',
		meaning: 'Width, projection and thickness of the entrance canopy, the accent of a house',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-10'
	},
	entranceCanopyHeightM: {
		value: 2.8,
		unit: 'm',
		meaning: 'Height of the canopy underside above the entrance floor',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-10'
	},
	windowPitchM: {
		value: 5,
		unit: 'm',
		meaning: 'Wall length per opening along an exposed side',
		bounds: { exclusiveMin: 0 },
		principle: 'MAT-12'
	},
	windowWidthM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Width of an upper-storey opening',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	},
	windowHeightM: {
		value: 1.6,
		unit: 'm',
		meaning: 'Height of an upper-storey opening',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	},
	windowSillM: {
		value: 0.9,
		unit: 'm',
		meaning: 'Sill height of an upper-storey opening above its floor',
		bounds: { min: 0 },
		principle: 'FORM-3'
	},
	groundOpeningHeightM: {
		value: 2.4,
		unit: 'm',
		meaning: 'Height of a ground-storey opening, standing on the floor',
		bounds: { exclusiveMin: 0 },
		principle: 'FORM-3'
	},
	openingDepthM: {
		value: 0.1,
		unit: 'm',
		meaning: 'Thickness of the dark back of an opening, centered on the wall plane',
		bounds: { exclusiveMin: 0 },
		rationale: 'Thin enough to read as a pane, thick enough to avoid depth fighting with the wall.'
	}
});
