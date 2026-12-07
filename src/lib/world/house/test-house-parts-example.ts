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

export type StudyFixture = Readonly<{ settings: HouseSettings; parts: readonly PartSpec[] }>;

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
