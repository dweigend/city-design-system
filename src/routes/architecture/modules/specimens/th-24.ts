import type { StudySpecimen } from './specimen';

/** A slender core carrying staggered pods and trays beside a switchback stair. */
export const th24: StudySpecimen = {
	id: 'th-24',
	title: 'Cantilevers on a vertical core',
	seed: 24,
	site: { lengthM: 40, widthM: 40, cellSizeM: 5 },
	lattice: 'box',
	levelHeightM: 1.4,
	storeys: 28,
	system: 'stack',
	bodies: [],
	core: {
		id: 'spindle',
		cell: [0, 0],
		storeys: 28,
		docks: [
			{
				id: 'entry-tray',
				level: 3,
				direction: '+y',
				storeys: 1,
				footprint: { x: [-2, 1], y: [1, 1] }
			},
			{
				id: 'green-tray',
				level: 7,
				direction: '+x',
				storeys: 1,
				footprint: { x: [1, 2], y: [-1, 1] }
			},
			{
				id: 'green-pod',
				level: 9,
				direction: '+x',
				storeys: 4,
				footprint: { x: [1, 2], y: [0, 1] }
			},
			{
				id: 'middle-tray',
				level: 13,
				direction: '+y',
				storeys: 1,
				footprint: { x: [-1, 1], y: [1, 1] }
			},
			{
				id: 'gold-pod',
				level: 16,
				direction: '+x',
				storeys: 4,
				footprint: { x: [1, 3], y: [0, 1] },
				compact: { x: [1, 2], y: [0, 1] }
			},
			{
				id: 'upper-pod',
				level: 21,
				direction: '+y',
				storeys: 4,
				footprint: { x: [-1, 0], y: [1, 2] }
			},
			{
				id: 'roof-tray',
				level: 27,
				direction: '+x',
				storeys: 1,
				footprint: { x: [1, 1], y: [0, 0] }
			}
		]
	},
	massSlots: {
		spindle: 'spindle',
		'entry-tray': 'chalk-slab',
		'green-tray': 'moss-slab',
		'green-pod': 'moss',
		'middle-tray': 'moss-slab',
		'gold-pod': 'canary',
		'upper-pod': 'canary',
		'roof-tray': 'copper-slab'
	},
	stair: {
		id: 'th-24-stair',
		figure: 'zigzag',
		widthM: 1.6,
		rail: false,
		tone: 'ochre',
		stops: Array.from({ length: 28 }, (_, level) => ({
			module: 'spindle',
			cell: [0, 0],
			level,
			facing: level % 2 ? '-x' : '-y'
		}))
	},
	camera: {
		bearingRad: -Math.PI / 5,
		elevationRad: Math.PI / 9,
		fill: 0.94,
		zoom: 1.08,
		marginM: 0.8
	}
};
