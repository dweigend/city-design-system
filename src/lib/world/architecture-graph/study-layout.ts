import type { Op } from '../../core/dataflow';
import { encodeKey } from '../../core/ref';
import { applyBodyInsert, bodyInsertOp } from './body-insert';
import { bodyFrameOp, bodyPlacementOp, type BodyState } from './body-placement';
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

export const studyPlacementOp = {
	id: 'place-study-bodies' as const,
	version: '1',
	ports,
	portSpecs,
	run({ state, layout }) {
		for (const frame of layout.frames ?? []) {
			const result = bodyFrameOp.run(state, { ...frame, version: studyVersion });
			if (!result.ok) return result;
			state = result.value;
		}
		for (const placement of layout.placements) {
			const result = bodyPlacementOp.run(state, { ...placement, version: studyVersion });
			if (!result.ok) return result;
			state = result.value;
		}
		return { ok: true, value: state };
	}
} satisfies Op<Input, BodyState, undefined>;

export const studyInsertsOp = {
	id: 'insert-study-guests' as const,
	version: '1',
	ports,
	portSpecs,
	run({ state, layout }) {
		for (const params of layout.inserts ?? []) {
			const nodeId = encodeKey([bodyInsertOp.id, 'guest', params.guest]);
			// The insert's stable author key is also used by explicit body-insert documents.
			const result = applyBodyInsert(state, { ...params, version: studyVersion }, nodeId);
			if (!result.ok) return result;
			state = result.value;
		}
		return { ok: true, value: state };
	}
} satisfies Op<Input, BodyState, undefined>;
