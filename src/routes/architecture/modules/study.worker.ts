import { createStudyDrawListPacker } from './study-draw-list';
import { createStudyExecutor } from './study-executor';
import type { StudyCommand, StudyReply, StudyRequest } from './study-wire';

const execute = createStudyExecutor();
const packStudyDrawList = createStudyDrawListPacker();
const host = self as unknown as {
	onmessage: (event: MessageEvent<StudyCommand>) => void;
	postMessage: (reply: StudyReply, transfers: ArrayBuffer[]) => void;
};
let pending: StudyRequest | undefined;
let scheduled = false;
let latest = -Infinity;

function runPending() {
	scheduled = false;
	const request = pending;
	pending = undefined;
	if (!request || request.revision !== latest) return;
	const result = execute(request);
	if (!result.ok) {
		host.postMessage({ ...result, drawList: [] }, []);
		return;
	}
	try {
		const { drawables, ...reply } = result;
		if (reply.retainDrawList) {
			host.postMessage({ ...reply, drawList: [] }, []);
			return;
		}
		const { drawList, transfers } = packStudyDrawList(drawables);
		host.postMessage({ ...reply, drawList }, transfers);
	} catch (error) {
		host.postMessage(
			{
				ok: false,
				revision: request.revision,
				appliedActionId: result.appliedActionId,
				checkpoint: result.checkpoint,
				drawList: [],
				diagnostic: {
					code: 'study-worker',
					message: error instanceof Error ? error.message : String(error)
				}
			},
			[]
		);
	}
}

host.onmessage = ({ data }) => {
	if ('cancel' in data) {
		if (pending?.revision === data.cancel) pending = undefined;
		return;
	}
	if (data.revision <= latest) return;
	latest = data.revision;
	pending = data;
	// Let queued messages supersede an obsolete revision before starting synchronous graph work.
	if (!scheduled) {
		scheduled = true;
		setTimeout(runPending);
	}
};
