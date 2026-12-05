import type { StudySpecimen } from './specimen';

/** A recessed colonnade, a compact band with a V2 stair, and a two-step upper block. */
export const th14: StudySpecimen = {
	id: 'th-14',
	title: 'Zigzag stair on a layered block',
	seed: 14,
	site: { lengthM: 40, widthM: 40, cellSizeM: 5 },
	lattice: 'box',
	levelHeightM: 3,
	storeys: 10,
	system: 'stack',
	bodies: [],
	bands: [
		{
			id: 'plinth',
			storeys: 2,
			footprint: { x: [-2, 2], y: [-2, 2] },
			levelMasks: {
				0: [
					{ x: [-1, 1], y: [-1, 1] },
					...([-2, 0, 2] as const).flatMap((x) =>
						([-2, 0, 2] as const).map((y) => ({ x: [x, x] as const, y: [y, y] as const }))
					)
				]
			}
		},
		{ id: 'band', storeys: 3, footprint: { x: [-1, 2], y: [-1, 2] } },
		{
			id: 'upper',
			storeys: 5,
			footprint: { x: [-1, 2], y: [-1, 2] },
			levelMasks: { 4: [{ x: [0, 2], y: [0, 2] }] }
		}
	],
	massSlots: { plinth: 'stone', band: 'rose', upper: 'glazed-crown' },
	stair: {
		id: 'th-14-stair',
		figure: 'zigzag',
		widthM: 2,
		plinth: false,
		rail: false,
		tone: 'ink',
		stops: [
			{ module: 'band', cell: [2, -1], level: 4, facing: '-y', at: 'top' },
			{ module: 'band', cell: [-1, -1], level: 2, facing: '-x', at: 'top' },
			{ module: 'band', cell: [-1, 2], level: 4, facing: '-x', at: 'top' }
		]
	},
	camera: {
		bearingRad: -Math.PI / 5,
		elevationRad: Math.PI / 8,
		fill: 0.94,
		zoom: 1.06,
		marginM: 0.6
	}
};
