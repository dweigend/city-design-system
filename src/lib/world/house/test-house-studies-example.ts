import type { Vec2 } from '../../core/geometry';
import {
	circulation,
	cut,
	frame,
	mass,
	pose,
	shell,
	span,
	study,
	suspendedGantry,
	type StudyFixture
} from './test-house-parts-example';

// Adapted from the study recipes in architecture-studies/tectonic-houses.ts.
export const testHouseStudies = {
	'th-01': study({ typology: 'row', height: 10.5 }, pose('setback', 'base-1', { stepM: 0.35 })),
	'th-02': study(
		{ typology: 'courtyard', style: 'memphis', height: 10.5 },
		mass('box', { offsetM: [-9, 0], width: 5, depth: 3.5 }),
		mass('chamfer', { offsetM: [-8, 6], width: 3, stories: 3 }),
		pose('polar', 'box-1', { yaw: 0.28, radiusM: 9.5 })
	),
	'th-03': study(
		{ typology: 'courtyard', style: 'organic', structure: 'frame' },
		mass('box', { offsetM: [-8, -5], width: 2 }),
		mass('box', { offsetM: [-8, 4], width: 2, stories: 2 }),
		mass('round', { on: 'box-1', width: 4, depth: 4 }),
		mass('round', { on: 'box-2', width: 4.5, depth: 4.5 }),
		frame('mast', 'annex')
	),
	'th-04': study(
		{ typology: 'hall', height: 7, style: 'memphis' },
		mass('round', { offsetM: [-10, 1], width: 4, stories: 4 }),
		shell('plate', 'base-1', { thicknessM: 0.22 })
	),
	'th-05': study(
		{ typology: 'tower', structure: 'frame', height: 21, style: 'memphis' },
		mass('round', { offsetM: [11, -3], width: 4, depth: 5 }),
		pose('polar', 'round-1', { yaw: -0.3, radiusM: 11 }),
		pose('twist', 'shaft-1', { angle: 0.18 })
	),
	'th-06': study(
		{ typology: 'hall', structure: 'frame', height: 10.5, style: 'archigram' },
		...circulation('tube', 2),
		frame('exoskeleton', 'annex')
	),
	'th-07': study(
		{ typology: 'tower', style: 'organic', height: 17.5 },
		mass('box', { offsetM: [-10, 1], width: 2, stories: 3 }),
		mass('pod', { on: 'box-1', width: 5 }),
		mass('box', { offsetM: [10, 2], width: 2, stories: 2 }),
		mass('round', { on: 'box-2', width: 4 }),
		{ kind: 'dress', options: { type: 'roof', on: 'pod-1', shape: 'dome' } },
		{ kind: 'dress', options: { type: 'asset', on: 'pod-1', asset: 'porthole' } }
	),
	'th-08': study(
		{ typology: 'row', width: 8, height: 7, style: 'organic' },
		mass('round', { offsetM: [-10, 2], width: 5, stories: 2 }),
		mass('box', { on: 'base-1', width: 6, depth: 4 }),
		pose('cantilever', 'box-1', { reachM: 3.5 })
	),
	'th-09': study(
		{ typology: 'tower', structure: 'frame', style: 'archigram' },
		...circulation('deck', 2, -12),
		frame('braced', 'annex')
	),
	'th-10': study(
		{ typology: 'row', structure: 'frame', style: 'archigram', width: 8, height: 7 },
		mass('box', { offsetM: [-8, 0], width: 2 }),
		mass('capsule', { on: 'box-1', width: 5, depth: 2.4 }),
		mass('capsule', { offsetM: [8, 2], width: 5, depth: 2.6, stories: 2 }),
		frame('grid', 'annex')
	),
	'th-11': study(
		{ typology: 'row', height: 10.5, width: 10 },
		mass('box', { offsetM: [-9, 1], width: 4, stories: 2 }),
		cut('arch', 'base-1.south', { story: 1, depthM: 1.8 })
	),
	'th-12': study(
		{ typology: 'hall', height: 10.5, style: 'memphis' },
		mass('box', { through: ['base-1'], width: 3.5, depth: 2.6 }),
		cut('recess', 'base-1.south', { story: 2, depthM: 1.1 }),
		shell('band', 'base-1', { bandHeightM: 0.5, bandCount: 3 })
	),
	'th-13': study(
		{ typology: 'tower', structure: 'frame', style: 'archigram' },
		mass('box', { on: 'base-1.east', width: 3.5, depth: 2.6 }),
		pose('cantilever', 'box-1', { reachM: 1.7 }),
		frame('mast', 'shaft-1')
	),
	'th-14': study(
		{ typology: 'row', structure: 'frame', style: 'memphis', height: 10.5 },
		mass('box', { offsetM: [12, 0], width: 4, stories: 2 }),
		cut('recess', 'base-1.south', { story: 1, depthM: 1.3 }),
		shell('band', 'base-1', { bandCount: 3, pitchM: 1.9 }),
		span('stair', 'base-1.east', 'box-1.west')
	),
	'th-15': study(
		{ typology: 'hall', structure: 'frame', height: 10.5, width: 13 },
		mass('box', { through: ['base-1'], width: 2.6, depth: 3.2 }),
		cut('pierce', 'base-1.south', { story: 2, widthM: 3.8 }),
		shell('perforated', 'base-1')
	),
	'th-16': study(
		{ typology: 'hall', width: 14, height: 7, style: 'organic' },
		cut('court', 'base-1.top', { widthM: 4.5, heightM: 3.8, depthM: 2.8 })
	),
	'th-17': study(
		{ typology: 'row', width: 8, height: 7, structure: 'frame' },
		...suspendedGantry('base-1', 6, 4.2),
		frame('fanned-truss', 'base-1')
	),
	'th-18': study(
		{ typology: 'hall', structure: 'frame', style: 'memphis', height: 7 },
		mass('box', { offsetM: [11, -2], width: 4, depth: 5, stories: 5 }),
		shell('plate', 'base-1'),
		cut('recess', 'base-1.south', { story: 1, depthM: 1.5 }),
		cut('pierce', 'box-1.east', { story: 3 }),
		shell('tensile-sail', 'core-1')
	),
	'th-19': study(
		{ typology: 'row', width: 11, height: 7 },
		cut('arch', 'base-1.south', { story: 1, depthM: 11 })
	),
	'th-20': study(
		{ typology: 'row', height: 14, width: 10 },
		mass('box', { offsetM: [10, -1], width: 3, depth: 4, stories: 3 }),
		mass('box', { on: 'box-1', width: 4, depth: 5 }),
		pose('cantilever', 'box-2', { reachM: 2.3 }),
		pose('setback', 'base-1', { stepM: 0.2 })
	),
	'th-21': study(
		{ typology: 'courtyard', width: 9, height: 10.5, style: 'organic' },
		mass('ribbon', { offsetM: [0, -9], width: 14, depth: 5, stories: 3 })
	),
	'th-22': study(
		{ typology: 'hall', structure: 'frame', width: 15, height: 14 },
		cut('well', 'base-1.top', { widthM: 4.2, heightM: 3.6 }),
		frame('grid', 'base-1')
	),
	'th-23': study(
		{ typology: 'row', width: 12, height: 7 },
		cut('sink', 'base-1.top', { widthM: 4, heightM: 3.5, depthM: 0.8 })
	),
	'th-24': study(
		{ typology: 'tower', structure: 'frame', height: 21 },
		mass('box', { offsetM: [0, -11], width: 4, stories: 2 }),
		mass('box', { on: 'box-1.east', width: 3, depth: 3 }),
		mass('box', { offsetM: [11, -11], width: 4, stories: 2 }),
		mass('box', { on: 'box-1.west', width: 3, depth: 3 }),
		mass('box', { offsetM: [-11, -11], width: 4, stories: 2 }),
		pose('turn', 'box-2', { offset: [0, 0, 3.5] }),
		span('stair', 'box-2.east', 'box-3.west'),
		span('stair', 'box-5.east', 'box-4.west'),
		shell('band', 'shaft-1', { bandCount: 2 })
	),
	'th-25': study(
		{ typology: 'hall', width: 9, height: 7, structure: 'frame', style: 'archigram' },
		...suspendedGantry('base-1', 7, 5),
		frame('exoskeleton', 'base-1')
	),
	'th-26': study(
		{ typology: 'courtyard', height: 10.5 },
		...circulation('stair', 3),
		mass('box', { offsetM: [13, -11], width: 3.5, stories: 4 }),
		span('stair', 'box-2.east', 'box-3.west')
	),
	'th-27': study(
		{ typology: 'row', width: 13.5, height: 7 },
		shell('plate', 'base-1', { thicknessM: 0.35 })
	)
} satisfies Record<`th-${string}`, StudyFixture>;

export const testHouseFootprint: readonly Vec2[] = [
	[-18, -16],
	[18, -16],
	[18, 16],
	[-18, 16]
];
