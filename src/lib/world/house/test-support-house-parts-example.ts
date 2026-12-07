import { encodeKey } from '../../core/ref';
import { readBasinDimensions, type ModulePassport } from '../../domain/module-body';
import type {
	BodyId,
	CutOptions,
	FrameOptions,
	HouseSettings,
	MassOptions,
	PartSpec,
	PoseOptions,
	ShellOptions,
	SpanOptions
} from './contract';

export type StudyFixture = Readonly<{
	settings: HouseSettings;
	parts: readonly PartSpec[];
}>;

export const mass = (
	type: MassOptions['type'],
	options: Omit<MassOptions, 'type' | 'role'>
): PartSpec => ({ kind: 'mass', options: { role: 'annex', type, ...options } });
export const pose = (
	type: PoseOptions['type'],
	on: BodyId,
	options: Omit<PoseOptions, 'type' | 'on'>
): PartSpec => ({ kind: 'pose', options: { type, on, ...options } });
export const cut = (
	type: CutOptions['type'],
	on: CutOptions['on'],
	options: Omit<CutOptions, 'type' | 'on'> = {}
): PartSpec => ({ kind: 'cut', options: { type, on, ...options } });
export const shell = (
	type: ShellOptions['type'],
	on: BodyId,
	options: Omit<ShellOptions, 'type' | 'on'> = {}
): PartSpec => ({ kind: 'shell', options: { type, on, ...options } });
export const frame = (type: FrameOptions['type'], on: FrameOptions['on']): PartSpec => ({
	kind: 'frame',
	options: { type, on }
});

export function span(
	type: SpanOptions['type'],
	from: SpanOptions['from'],
	to: SpanOptions['to']
): PartSpec {
	return { kind: 'span', options: { type, from, to, widthM: 1.2, clearanceM: 1.9 } };
}

export function circulation(
	type: SpanOptions['type'],
	eastStories: number,
	north = -11
): PartSpec[] {
	return [
		mass('box', { offsetM: [-6, north], width: 4, stories: 2 }),
		mass('box', { offsetM: [6, north], width: 4, stories: eastStories }),
		span(type, 'box-1.east', 'box-2.west')
	];
}

export function suspendedGantry(host: BodyId, headWidth: number, reachM: number): PartSpec[] {
	return [
		mass('box', { on: host, width: headWidth, depth: 3 }),
		mass('pod', { on: 'box-1.east', width: 2, depth: 1.8 }),
		pose('turn', 'pod-1', { offset: [reachM, 0, 0] }),
		pose('cantilever', 'box-1', { reachM }),
		pose('hang', 'pod-1', { dropM: 0.6 })
	];
}

export function study(settings: HouseSettings, ...parts: PartSpec[]): StudyFixture {
	return { settings, parts };
}

const storageId = 'roof-retention';

/** Returns the authored th-23 roof basin passport, including both water ports. */
export function createRoofBasinStudyPassport(): ModulePassport {
	const flow = { value: 3, unit: 'm³/h' } as const;
	return {
		infrastructure: {
			ports: [
				{
					id: 'runoff',
					socket: encodeKey(['side', '3']),
					service: 'water',
					direction: 'in',
					capacity: flow
				},
				{
					id: 'drain',
					socket: encodeKey(['side', '1']),
					service: 'water',
					direction: 'out',
					capacity: flow
				}
			],
			storage: [
				{
					id: storageId,
					kind: 'basin',
					capacity: 9,
					unit: 'm³',
					ports: ['runoff', 'drain'],
					depthM: 0.6
				}
			]
		}
	};
}

/** Adapts the roof-retention passport from the tectonic study to a house sink. */
export function roofBasinStudy(): StudyFixture {
	const waterPassport = createRoofBasinStudyPassport();
	const { widthM, depthM } = readBasinDimensions(waterPassport, storageId);
	return study(
		{ typology: 'row', width: 12, height: 7 },
		cut('sink', 'base-1.top', { widthM, heightM: widthM, depthM, rimM: 0.6 })
	);
}

export function dockedSpindleStudy(): StudyFixture {
	return study(
		{ typology: 'tower', structure: 'frame', width: 8, height: 3.5 },
		mass('box', { on: 'base-1', width: 8, stories: 4 }),
		mass('box', { on: 'box-1.south', width: 5, depth: 4 }),
		mass('box', { on: 'box-1.east', width: 4, depth: 5 }),
		mass('box', { on: 'box-1.north', width: 5, depth: 4 }),
		mass('box', { on: 'box-1.west', width: 4, depth: 5 }),
		pose('turn', 'box-2', { offset: [-6, 0, 0] }),
		pose('turn', 'box-3', { offset: [0, -6, 3.5] }),
		pose('turn', 'box-4', { offset: [6, 0, 7] }),
		pose('turn', 'box-5', { offset: [0, 6, 10.5] }),
		span('stair', 'box-2.east', 'box-3.west'),
		span('stair', 'box-3.north', 'box-4.south'),
		span('stair', 'box-4.west', 'box-5.east'),
		shell('band', 'box-1', { bandCount: 2 })
	);
}
