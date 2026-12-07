import type { Drawable } from '$lib/scene/surface';
import { createStudyDrawListReader } from './study-draw-list';
import type {
	StudyAction,
	StudyCheckpoint,
	StudyDisplay,
	StudyLimitEdit,
	StudyReply,
	StudySessionRequest
} from './study-wire';

type Receive = (reply: StudyReply, drawables?: readonly Drawable[]) => void;

/** Tracks the latest requested revision and replays unacknowledged edits in order. */
export function createStudyClient(receive: Receive) {
	let worker: Worker | undefined;
	let fallback:
		Promise<ReturnType<typeof import('./study-executor').createStudyExecutor>> | undefined;
	let readDrawList = createStudyDrawListReader();
	let revision = 0;
	let settlement = { revision: 0, ok: true };
	let retriedRevision: number | undefined;
	let closed = false;
	let started = false;
	let restoring = false;
	let nextAction = 0;
	let drawRevision: number | undefined;
	let checkpoint: StudyCheckpoint | undefined;
	let actions: StudySessionRequest['session']['actions'] = [];
	let request: StudySessionRequest | undefined;

	function accept(reply: StudyReply, drawables?: readonly Drawable[]) {
		if (closed || reply.revision !== revision) return;
		settlement = { revision: reply.revision, ok: reply.ok };
		if (reply.checkpoint) {
			checkpoint = reply.checkpoint;
			restoring = false;
			actions = actions.filter(({ id }) => id > reply.appliedActionId);
		}
		if (reply.ok && reply.snapshot) drawRevision = reply.snapshot.drawRevision;
		receive(
			reply,
			drawables ?? (reply.ok && !reply.retainDrawList ? readDrawList(reply.drawList) : undefined)
		);
	}

	async function runFallback(next: StudySessionRequest) {
		fallback ??= import('./study-executor').then(({ createStudyExecutor }) =>
			createStudyExecutor()
		);
		try {
			const execute = await fallback;
			if (closed || next.revision !== revision) return;
			const result = execute(next);
			if (result.ok) {
				const { drawables, ...reply } = result;
				accept({ ...reply, drawList: [] }, drawables);
			} else accept({ ...result, drawList: [] });
		} catch (error) {
			reportFailure(next.revision, error instanceof Error ? error.message : String(error));
		}
	}

	function reportFailure(id: number, message: string) {
		accept({
			revision: id,
			appliedActionId: checkpoint?.appliedActionId ?? 0,
			ok: false,
			drawList: [],
			diagnostic: { code: 'study-worker', message }
		});
	}

	function recover(failed: Worker, message: string) {
		if (closed || failed !== worker) return;
		failed.terminate();
		worker = undefined;
		restoring = true;
		drawRevision = undefined;
		readDrawList = createStudyDrawListReader();
		if (request && retriedRevision !== revision) {
			retriedRevision = revision;
			request = {
				...request,
				session: { actions, view: request.session.view, restore: checkpoint }
			};
			startWorker();
			if (worker) post(worker, request);
			else void runFallback(request);
			return;
		}
		reportFailure(revision, message);
	}

	function startWorker() {
		if (typeof Worker === 'undefined') return;
		try {
			const opened = new Worker(new URL('./study.worker.ts', import.meta.url), { type: 'module' });
			worker = opened;
			opened.onmessage = ({ data }: MessageEvent<StudyReply>) => {
				if (opened === worker) accept(data);
			};
			opened.onerror = (error) => {
				error.preventDefault();
				recover(opened, error.message || 'The study worker stopped.');
			};
			opened.onmessageerror = () => recover(opened, 'The study worker reply could not be read.');
		} catch {
			// Worker construction can fail on hosts that restrict script workers.
		}
	}

	function pendingTarget({ target }: StudyLimitEdit) {
		const pending = actions.findLast(
			({ action }) =>
				action.kind === 'limit' &&
				action.edit.target.nodeId === target.nodeId &&
				action.edit.target.parameterId === target.parameterId
		)?.action;
		return pending?.kind === 'limit' ? pending.edit.targetValue : undefined;
	}

	function send(view: StudyDisplay, action?: StudyAction) {
		if (!started || closed) return;
		if (action?.kind === 'limit') {
			const target = pendingTarget(action.edit);
			if ((target ?? action.edit.startValue) === action.edit.targetValue) {
				if (target === undefined || settlement.ok || settlement.revision !== revision) return;
				// A repeated release can retry the failed request with its original action ID.
				action = undefined;
			}
		}
		if (action) actions = [...actions, { id: ++nextAction, action }];
		const previous = request;
		request = {
			revision: ++revision,
			intent: 'session',
			session: { actions, view, drawRevision, restore: restoring ? checkpoint : undefined }
		};
		if (!worker && !fallback && restoring) startWorker();
		const destination = worker;
		if (!destination) {
			void runFallback(request);
			return;
		}
		post(destination, request, restoring ? undefined : previous?.revision);
	}

	function post(destination: Worker, next: StudySessionRequest, cancel?: number) {
		try {
			if (cancel !== undefined) destination.postMessage({ cancel });
			destination.postMessage(next);
		} catch (error) {
			recover(destination, error instanceof Error ? error.message : String(error));
		}
	}

	return {
		get pending() {
			return revision !== settlement.revision;
		},
		start() {
			if (started || closed) return;
			started = true;
			startWorker();
		},
		send,
		close() {
			closed = true;
			worker?.terminate();
			actions = [];
			request = undefined;
		}
	};
}
