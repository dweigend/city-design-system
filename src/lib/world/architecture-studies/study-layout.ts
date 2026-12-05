import type { BodyOperation } from '../architecture-graph';
import {
	bodyPlacementDefaults,
	type BodyFrameParameters,
	type BodyPlacementParameters
} from '../../domain/module-body';
import { encodeKey } from '../../core/ref';
import { buildBodyInsertion, bodyInsertOp } from '../architecture-graph';
import { bodyFrameOp, bodyPlacementOp, type BodyState } from '../architecture-graph';
import { studyVersion, type StudyLayout } from './study-recipe';

type Input = Readonly<{ state: BodyState; layout: StudyLayout }>;
const ports = { inputs: ['state', 'layout'], outputs: ['state'] };
const portSpecs = {
	inputs: [
		{ name: 'state', kind: 'body-state' },
		{ name: 'layout', kind: 'study-layout' }
	],
	outputs: [{ name: 'state', kind: 'body-state' }]
};

type PlacementEdit = Pick<BodyPlacementParameters, 'body'> & Partial<BodyPlacementParameters>;

export type StudyPlacementEdits = Readonly<{
	frames?: readonly BodyFrameParameters[];
	placements?: readonly PlacementEdit[];
}>;

function applyEdits<T, E>(
	entries: readonly T[],
	edits: readonly E[],
	key: (entry: T | E) => string,
	merge: (entry: T | undefined, edit: E) => T
) {
	const pending = new Map(edits.map((edit) => [key(edit), edit]));
	const updated = entries.map((entry) => {
		const id = key(entry);
		const edit = pending.get(id);
		pending.delete(id);
		return edit ? merge(entry, edit) : entry;
	});
	return [...updated, ...Array.from(pending.values(), (edit) => merge(undefined, edit))];
}

export const studyPlacementOp = {
	id: 'place-study-bodies' as const,
	bodyAccess: () => ({ reads: 'all', writes: 'all' }),
	version: '4',
	ports,
	portSpecs,
	run({ state, layout }, edits?: StudyPlacementEdits) {
		const frames = edits?.frames?.length
			? applyEdits(
					layout.frames ?? [],
					edits.frames,
					({ frame }) => frame,
					(_, edit) => edit
				)
			: (layout.frames ?? []);
		const placements = edits?.placements?.length
			? applyEdits(
					layout.placements,
					edits.placements,
					({ body }) => body,
					(entry, edit) => ({ ...bodyPlacementDefaults, ...entry, ...edit })
				)
			: layout.placements;
		for (const frame of frames) {
			const result = bodyFrameOp.run(state, { ...frame, version: studyVersion });
			if (!result.ok) return result;
			state = result.value;
		}
		// Replay recipe placements as authored. A shape edit uses the explicit placement's seating.
		const edited = new Set(edits?.placements?.map(({ body }) => body));
		for (const placement of placements) {
			const result = bodyPlacementOp.run(
				state,
				{ ...placement, version: studyVersion },
				edited.has(placement.body)
			);
			if (!result.ok) return result;
			state = result.value;
		}
		return { ok: true, value: { ...state, ...(layout.datums && { datums: layout.datums }) } };
	}
} satisfies BodyOperation<Input, BodyState, StudyPlacementEdits | undefined>;

export const readStudyInsertId = (guest: string) => encodeKey([bodyInsertOp.id, 'guest', guest]);

export const studyInsertsOp = {
	id: 'insert-study-guests' as const,
	bodyAccess: () => ({ reads: 'all', writes: 'all' }),
	version: '1',
	ports,
	portSpecs,
	run({ state, layout }) {
		for (const params of layout.inserts ?? []) {
			const nodeId = readStudyInsertId(params.guest);
			// The insert's stable author key is also used by explicit body-insert documents.
			const result = buildBodyInsertion(state, { ...params, version: studyVersion }, nodeId);
			if (!result.ok) return result;
			state = result.value;
		}
		return { ok: true, value: state };
	}
} satisfies BodyOperation<Input, BodyState, undefined>;
