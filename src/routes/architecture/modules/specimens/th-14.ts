import type { StudySpecimen } from './specimen';

/** Th-14: a broad one-storey plinth, a three-storey middle band and a setback upper block. A dark
 * zigzag stair hangs on the band: it falls along the front from a door on the third storey to a
 * landing that wraps the corner, then climbs the whole side to the terrace door of the upper
 * block. Every landing meets a level port; the stair bears on the band through brackets. */
export const th14: StudySpecimen = {
	id: 'th-14',
	title: 'Zigzag stair on a layered block',
	seed: 14,
	site: { lengthM: 30, widthM: 40, cellSizeM: 5 },
	lattice: 'box',
	levelHeightM: 3,
	storeys: 9,
	system: 'stack',
	bodies: [
		{ module: 'plinth', x: [-2, 1], y: [-3, 2], levels: [0, 0] },
		{ module: 'band', x: [-1, 0], y: [-2, 1], levels: [1, 3] },
		{ module: 'upper', x: [-1, 0], y: [0, 1], levels: [4, 8] }
	],
	stair: {
		id: 'th-14-stair',
		figure: 'zigzag',
		widthM: 1.6,
		plinth: false,
		rail: false,
		tone: 'ink',
		stops: [
			{ module: 'band', cell: [0, -2], level: 3, facing: '-y' },
			{ module: 'band', cell: [-1, -2], level: 2, facing: '-x' },
			{ module: 'upper', cell: [-1, 1], level: 4, facing: '-x' }
		]
	},
	camera: { bearingRad: -Math.PI / 5, elevationRad: Math.PI / 6, fill: 0.96, zoom: 1.2, marginM: 1 }
};
