import { defaults } from '../../../config/organic-growth';
import type { Random, RandomState } from '../../core/random';
import { encodeKey } from '../../core/ref';
import {
	runSurfaceColonizationSlice,
	type SurfaceColonization,
	type SurfaceWalkState
} from '../../domain/branching-growth';
import { readRoofOrFacade, validateColonies, type ColonizationFace } from './colonization';

type Patch = SurfaceColonization &
	Pick<ColonizationFace, 'id' | 'body' | 'kind'> &
	Readonly<{ anchorIds: readonly string[] }>;
type Active = ReturnType<typeof readRoofOrFacade> &
	Readonly<{ walk: SurfaceWalkState; random: RandomState }>;
export type ColonizationWork = Readonly<{
	patches: readonly Patch[];
	stepsUsed: number;
	active?: Active;
}>;

function advanceFace(
	face: ColonizationFace,
	limit: number,
	slice: number,
	spacingM: number,
	random: Random,
	active?: Active
) {
	const { samples, anchorIds } = active ?? readRoofOrFacade(face, spacingM);
	const stream = random.derive(encodeKey(['colonize', face.id]));
	if (active) stream.state = active.random;
	const result = runSurfaceColonizationSlice(
		anchorIds,
		samples,
		{ stepBudget: limit },
		stream,
		slice,
		active?.walk
	);
	if ('continuation' in result)
		return { active: { samples, anchorIds, walk: result.continuation, random: stream.state } };
	return { patch: { id: face.id, body: face.body, kind: face.kind, anchorIds, ...result.result } };
}

const noSteps = /* Exact arithmetic: initial walker work count. */ 0;
const emptyWork: ColonizationWork = { patches: [], stepsUsed: noSteps };
const walkerSteps = (active?: Active) => active?.walk.stepsUsed ?? noSteps;

export function advanceWorldColonization(
	faces: readonly ColonizationFace[],
	budget: number,
	random: Random,
	sliceSteps: number,
	spacingM: number = defaults.surfacePatchSpacingM,
	saved?: ColonizationWork
) {
	if (!saved) validateColonies(faces, budget, spacingM);
	const initial = saved ?? emptyWork;
	const patches = [...initial.patches];
	let { stepsUsed: finishedSteps, active } = initial;
	const before = finishedSteps + walkerSteps(active);
	for (let index = patches.length; index < faces.length; index++) {
		const limit = Math.ceil((budget - finishedSteps) / (faces.length - index));
		const slice = before + sliceSteps - finishedSteps - walkerSteps(active);
		const face = advanceFace(faces[index], limit, slice, spacingM, random, active);
		if (face.active) {
			const stepsUsed = finishedSteps + face.active.walk.stepsUsed - before;
			return {
				stepsUsed,
				continuation: { patches, stepsUsed: finishedSteps, active: face.active }
			};
		}
		patches.push(face.patch);
		finishedSteps += face.patch.stepsUsed;
		active = undefined;
	}
	return { stepsUsed: finishedSteps - before, output: { patches, stepsUsed: finishedSteps } };
}

export function buildWorldColonization(
	faces: readonly ColonizationFace[],
	budget: number,
	random: Random,
	spacingM?: number
) {
	const result = advanceWorldColonization(faces, budget, random, budget, spacingM);
	if (result.output) return result.output;
	throw new RangeError('Surface colonies did not complete their work budget');
}
