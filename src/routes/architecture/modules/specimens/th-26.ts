import type { StudySpecimen } from './specimen';

/** Th-26: three tight bodies, a pink cube with a roof box, a tall navy tower and a low mint
 * house. A straight exterior stair on a solid plinth climbs along the front, past the tower's
 * foot, to a landing at the mint house's first-floor door, with a thin handrail on its open side. */
export const th26: StudySpecimen = {
	id: 'th-26',
	title: 'Straight stair on a plinth',
	seed: 26,
	site: { lengthM: 30, widthM: 20, cellSizeM: 5 },
	lattice: 'box',
	levelHeightM: 3,
	storeys: 5,
	system: 'stack',
	bodies: [
		{ module: 'cube', x: [-2, -1], y: [-1, 0], levels: [0, 2] },
		{ module: 'roof-box', x: [-2, -2], y: [0, 0], levels: [3, 3] },
		{ module: 'tower', x: [0, 0], y: [-1, 0], levels: [0, 4] },
		{ module: 'house', x: [1, 1], y: [-1, 0], levels: [0, 2] }
	],
	stair: {
		id: 'th-26-stair',
		figure: 'straight',
		widthM: 1.6,
		plinth: true,
		rail: true,
		tone: 'ochre',
		stops: [
			{ module: 'cube', cell: [-1, -1], level: 0, facing: '-y' },
			{ module: 'house', cell: [1, -1], level: 1, facing: '-y' }
		]
	},
	camera: {
		bearingRad: -Math.PI / 4,
		elevationRad: Math.PI / 6,
		fill: 0.96,
		zoom: 1.25,
		marginM: 1
	}
};
