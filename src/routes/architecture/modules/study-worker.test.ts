import { expect, spyOn, test } from 'bun:test';
import { createPackedMesh, readPackedMesh } from '$lib/core/object';
import type { Drawable } from '$lib/scene/surface';
import { createStudyDrawListPacker, createStudyDrawListReader } from './study-draw-list';
import { createStudyClient } from './study-client';
import { createStudyExecutor } from './study-executor';
import { ModuleStudy } from './study-session';
import type { StudyAction, StudyCommand, StudyReply, StudySessionRequest } from './study-wire';

test('a transferred reply owns its two arenas and shares views within that reply', () => {
	const positions = new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
	const indices = new Uint32Array([0, 1, 2]);
	const shape = createPackedMesh({ positions, indices });
	const first = { id: 'a', color: '--paper', finish: 'matte', shape } satisfies Drawable;
	const pack = createStudyDrawListPacker();
	const read = createStudyDrawListReader();
	const { drawList, transfers } = pack([first, { ...first, id: 'b' }]);
	expect(transfers).toHaveLength(2);
	expect(drawList[0].shape).toBe(drawList[1].shape);
	const delivered = read(structuredClone(drawList, { transfer: transfers }));
	expect(transfers.map(({ byteLength }) => byteLength)).toEqual([0, 0]);
	expect(delivered[0].shape).toBe(delivered[1].shape);
	expect(delivered[0].shape).toEqual(shape);
	if (delivered[0].shape.kind !== 'mesh') throw new Error('Expected the transferred mesh');
	expect(readPackedMesh(delivered[0].shape)?.positions).toEqual(positions);
	expect(positions.length).toBe(9);
	expect(indices.length).toBe(3);
});

test('a new drawable sharing a retained mesh preserves the retained shape key and identity', () => {
	const shape = createPackedMesh({
		positions: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
		indices: new Uint32Array([0, 1, 2])
	});
	const retained = { id: 'retained', color: '--paper', finish: 'matte', shape } satisfies Drawable;
	const added = { id: 'new', color: '--paper', finish: 'matte', shape } satisfies Drawable;
	const pack = createStudyDrawListPacker();
	const read = createStudyDrawListReader();
	const first = pack([retained]);
	const firstDelivered = read(structuredClone(first.drawList, { transfer: first.transfers }));
	const second = pack([added, retained]);
	expect(second.drawList.map(({ shapeKey }) => shapeKey)).toEqual([
		first.drawList[0].shapeKey,
		first.drawList[0].shapeKey
	]);
	const secondDelivered = read(structuredClone(second.drawList, { transfer: second.transfers }));
	expect(secondDelivered[1].shape).toBe(firstDelivered[0].shape);
	expect(secondDelivered[0].shape).toBe(firstDelivered[0].shape);
});

test('exact source-shape match takes precedence over equal-geometry fallback by drawable ID', () => {
	const x = createPackedMesh({
		positions: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
		indices: new Uint32Array([0, 1, 2])
	});
	const y = createPackedMesh({
		positions: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
		indices: new Uint32Array([0, 1, 2])
	});
	const pack = createStudyDrawListPacker();
	const read = createStudyDrawListReader();
	const first = pack([
		{ id: 'A', color: '--paper', finish: 'matte', shape: x },
		{ id: 'B', color: '--paper', finish: 'matte', shape: y }
	]);
	const firstDelivered = read(structuredClone(first.drawList, { transfer: first.transfers }));
	const second = pack([
		{ id: 'A', color: '--paper', finish: 'matte', shape: y },
		{ id: 'B', color: '--paper', finish: 'matte', shape: y }
	]);
	expect(second.drawList.map(({ shapeKey }) => shapeKey)).toEqual([
		first.drawList[1].shapeKey,
		first.drawList[1].shapeKey
	]);
	const secondDelivered = read(structuredClone(second.drawList, { transfer: second.transfers }));
	expect(secondDelivered[1].shape).toBe(firstDelivered[1].shape);
	expect(secondDelivered[0].shape).toBe(firstDelivered[1].shape);
});

const session = { actions: [], view: { guide: false, tool: 'module' } } as const;

test('run and limited edits reuse the session and commit an accepted value', () => {
	const execute = createStudyExecutor();
	const request = { intent: 'session', session } as const;
	const first = execute({ ...request, revision: 1 });
	if (!first.ok || !first.snapshot?.bodyId) throw new Error('Expected initial study');
	const repeated = execute({
		...request,
		revision: 2,
		session: { ...session, drawRevision: first.snapshot.drawRevision }
	});
	expect(repeated).toMatchObject({ ok: true, retainDrawList: true, drawables: [] });

	const edit = {
		target: { nodeId: first.snapshot.bodyId, parameterId: 'fill/0' },
		startValue: first.snapshot.bodyShape.fill[0],
		targetValue: 0.85,
		step: 0.01
	};
	const limit = {
		...request,
		revision: 3,
		session: { ...session, actions: [{ id: 1, action: { kind: 'limit', edit } }] }
	} as const;
	const updated = execute(limit);
	expect(updated).toMatchObject({ ok: true, limitedValue: 0.85, appliedActionId: 1 });
	if (!updated.ok || !updated.snapshot) throw new Error('Expected accepted edit');
	expect(updated.snapshot.bodyShape.fill[0]).toBe(0.85);
	const replay = execute({ ...limit, revision: 4 });
	expect(replay).toMatchObject({
		ok: true,
		appliedActionId: 1,
		snapshot: { drawRevision: updated.snapshot.drawRevision }
	});
});

test('a late reply cannot replace the latest client revision', () => {
	const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
	const commands: StudyCommand[] = [];
	const events: { message?: (event: MessageEvent<StudyReply>) => void } = {};
	class ControlledWorker {
		set onmessage(handler: (event: MessageEvent<StudyReply>) => void) {
			events.message = handler;
		}
		postMessage(command: StudyCommand) {
			commands.push(command);
		}
		terminate() {}
	}
	Object.defineProperty(globalThis, 'Worker', { value: ControlledWorker, configurable: true });
	const accepted: number[] = [];
	const client = createStudyClient(({ revision }) => accepted.push(revision));
	try {
		client.start();
		client.send(session.view);
		client.send({ ...session.view, guide: true });
		expect(commands).toHaveLength(3);
		expect(commands[1]).toEqual({ cancel: 1 });
		const reply = (revision: number) =>
			events.message?.(
				new MessageEvent('message', {
					data: { revision, appliedActionId: 0, ok: true, drawList: [], diagnostic: null }
				})
			);
		reply(2);
		reply(1);
		expect(accepted).toEqual([2]);
	} finally {
		client.close();
		if (descriptor) Object.defineProperty(globalThis, 'Worker', descriptor);
		else Reflect.deleteProperty(globalThis, 'Worker');
	}
});

test('the module worker returns a run with transferable geometry', async () => {
	const worker = new Worker(new URL('./study.worker.ts', import.meta.url));
	try {
		const complete = new Promise<StudyReply>((resolve, reject) => {
			worker.onerror = reject;
			worker.onmessage = ({ data }: MessageEvent<StudyReply>) => resolve(data);
		});
		worker.postMessage({
			session,
			intent: 'session',
			revision: 1
		} satisfies StudyCommand);
		const reply = await complete;
		expect(reply).toMatchObject({ revision: 1, ok: true });
		expect(
			reply.drawList.some(({ shape }) => shape.kind === 'mesh' && shape.positions.length)
		).toBe(true);
	} finally {
		worker.terminate();
	}
});

test('unchanged shapes retain identity through transferred worker replies', () => {
	const execute = createStudyExecutor();
	const pack = createStudyDrawListPacker();
	const read = createStudyDrawListReader();
	const draw = (request: StudySessionRequest) => {
		const reply = execute(request);
		if (!reply.ok) throw new Error(reply.diagnostic.message);
		const { drawList, transfers } = pack(reply.drawables);
		return read(structuredClone(drawList, { transfer: transfers }));
	};
	const before = draw({ revision: 1, intent: 'session', session });
	const after = draw({
		revision: 2,
		intent: 'session',
		session: { ...session, view: { ...session.view, tool: 'connection' } }
	});
	const body = before.find(({ id }) => id.startsWith('module/'));
	const retained = after.find(({ id }) => id === body?.id);
	expect(body?.shape).toBeDefined();
	expect(retained?.shape).toBe(body?.shape);
});

test('incremental replies retain only the buffers for active meshes', () => {
	const pack = createStudyDrawListPacker();
	const read = createStudyDrawListReader();
	const mesh = (width: number) =>
		createPackedMesh({
			positions: new Float64Array([0, 0, 0, width, 0, 0, 0, 1, 0]),
			indices: new Uint32Array([0, 1, 2])
		});
	const parts: Drawable[] = Array.from({ length: 32 }, (_, i) => ({
		id: String(i),
		color: '--paper',
		finish: 'matte',
		shape: mesh(i + 1)
	}));
	const deliver = () => {
		const { drawList, transfers } = pack(parts);
		return read(structuredClone(drawList, { transfer: transfers }));
	};
	let active = deliver();
	for (const [i, part] of parts.entries()) {
		parts[i] = { ...part, shape: mesh(i + 2) };
		const next = deliver();
		expect(next[i].shape).not.toBe(active[i].shape);
		for (const [j, drawable] of next.entries()) {
			if (j !== i) expect(drawable.shape).toBe(active[j].shape);
		}
		active = next;
	}
	const buffers = new Set<ArrayBuffer>();
	let activeBytes = 0;
	for (const { shape } of active) {
		const packed = shape.kind === 'mesh' && readPackedMesh(shape);
		if (!packed) throw new Error('Expected packed geometry');
		for (const view of [packed.positions, packed.indices]) {
			buffers.add(view.buffer);
			activeBytes += view.byteLength;
		}
	}
	expect([...buffers].reduce((bytes, buffer) => bytes + buffer.byteLength, 0)).toBe(activeBytes);
});

function request(revision: number, actions: StudySessionRequest['session']['actions'] = []) {
	return { revision, intent: 'session', session: { ...session, actions } } as const;
}

test('a late pick cannot alter the selection or occupancy after a superseding edit', () => {
	const execute = createStudyExecutor();
	const initial = execute(request(1));
	if (!initial.ok || !initial.snapshot?.bodyId || !initial.snapshot.preview)
		throw new Error('Expected the initial body');
	const [x, y] = initial.snapshot.preview.pivot;
	const pick = {
		kind: 'pick',
		tool: 'module',
		displayedRevision: initial.snapshot.drawRevision,
		ray: { origin: [x, y, 100], direction: [0, 0, -1] }
	} as const;
	const superseding: StudyAction = {
		kind: 'storeys',
		value: initial.snapshot.parameters.storeys + 1
	};
	const stale = execute(
		request(2, [
			{ id: 1, action: superseding },
			{ id: 2, action: pick }
		])
	);
	if (!stale.ok || !stale.snapshot) throw new Error('Expected the edited body');
	expect(stale.checkpoint?.state.sessions).toBeUndefined();
	expect(stale.appliedActionId).toBe(2);

	const fresh = execute(
		request(3, [
			{
				id: 3,
				action: { ...pick, displayedRevision: stale.snapshot.drawRevision }
			}
		])
	);
	expect(fresh.checkpoint?.state.sessions?.manual?.selection.selected).toBe(
		initial.snapshot.bodyId
	);
});

function withControlledWorkers(run: (workers: ControlledWorker[]) => void) {
	const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
	const workers: ControlledWorker[] = [];
	class Host extends ControlledWorker {
		constructor() {
			super();
			workers.push(this);
		}
	}
	Object.defineProperty(globalThis, 'Worker', { value: Host, configurable: true });
	try {
		run(workers);
	} finally {
		if (descriptor) Object.defineProperty(globalThis, 'Worker', descriptor);
		else Reflect.deleteProperty(globalThis, 'Worker');
	}
}

class ControlledWorker {
	onmessage?: (event: MessageEvent<StudyReply>) => void;
	onerror?: (event: ErrorEvent) => void;
	terminated = false;
	requests: StudySessionRequest[] = [];
	readonly #execute = createStudyExecutor();

	postMessage(command: StudyCommand) {
		if ('cancel' in command || command.intent !== 'session') return;
		this.requests.push(structuredClone(command));
	}

	reply() {
		const request = this.requests.at(-1);
		if (!request) throw new Error('Expected a pending request');
		const result = this.#execute(request);
		const data: StudyReply = { ...result, drawList: [] };
		this.onmessage?.(new MessageEvent('message', { data: structuredClone(data) }));
	}

	crash() {
		this.onerror?.({ preventDefault() {}, message: 'Interrupted worker' } as ErrorEvent);
	}

	terminate() {
		this.terminated = true;
	}
}

function fillX(nodeId: string, targetValue: number): StudyAction {
	return {
		kind: 'limit',
		edit: { target: { nodeId, parameterId: 'fill/0' }, startValue: 1, targetValue, step: 0.01 }
	};
}

test('two releases from 1 to 0.85 and back to 1 both reach the worker before a reply', () => {
	withControlledWorkers((workers) => {
		const replies: StudyReply[] = [];
		const client = createStudyClient((reply) => replies.push(reply));
		try {
			client.start();
			client.send(session.view);
			const [worker] = workers;
			worker.reply();
			const initial = replies[0];
			if (!initial.ok || !initial.snapshot?.bodyId) throw new Error('Expected a body');
			const { bodyId, bodyShape } = initial.snapshot;
			expect(bodyShape.fill[0]).toBe(1);
			client.send(session.view, fillX(bodyId, 0.85));
			client.send(session.view, fillX(bodyId, 1));
			expect(worker.requests).toHaveLength(3);
			expect(worker.requests[2]).not.toHaveProperty('doc');
			expect(worker.requests[2].session.actions).toMatchObject([
				{ action: { edit: { targetValue: 0.85 } } },
				{ action: { edit: { targetValue: 1 } } }
			]);
			worker.reply();
			expect(replies.at(-1)).toMatchObject({
				ok: true,
				appliedActionId: 2,
				snapshot: { bodyShape: { fill: bodyShape.fill } }
			});
		} finally {
			client.close();
		}
	});
});

test('a replacement worker restores the acknowledged edit and replays the crashed request', () => {
	withControlledWorkers((workers) => {
		const replies: StudyReply[] = [];
		const client = createStudyClient((reply) => replies.push(reply));
		try {
			client.start();
			client.send(session.view);
			const [first] = workers;
			first.reply();
			const initial = replies[0];
			if (!initial.ok || !initial.snapshot?.bodyId) throw new Error('Expected a body');
			client.send(session.view, fillX(initial.snapshot.bodyId, 0.85));
			first.reply();
			const release = fillX(initial.snapshot.bodyId, 0.75);
			client.send(session.view, release);
			first.crash();
			expect(first.terminated).toBe(true);
			expect(replies).toHaveLength(2);

			const [, replacement] = workers;
			expect(replacement.requests[0]).toMatchObject({
				revision: 3,
				session: { restore: { appliedActionId: 1 }, actions: [{ id: 2, action: release }] }
			});
			replacement.reply();
			expect(replies.at(-1)).toMatchObject({
				ok: true,
				appliedActionId: 2,
				snapshot: { bodyShape: { fill: [0.75, 1, 1] } }
			});

			const nextRelease = fillX(initial.snapshot.bodyId, 0.65);
			client.send(session.view, nextRelease);
			replacement.crash();
			workers[2].crash();
			expect(workers).toHaveLength(3);
			expect(replies.at(-1)).toMatchObject({ ok: false, revision: 4, appliedActionId: 2 });
			client.send(session.view, nextRelease);
			expect(workers[3].requests[0].session.actions).toEqual([{ action: nextRelease, id: 3 }]);
			workers[3].reply();
			expect(replies.at(-1)).toMatchObject({
				ok: true,
				appliedActionId: 3,
				snapshot: { bodyShape: { fill: [0.65, 1, 1] } }
			});
		} finally {
			client.close();
		}
	});
});

test('a partial execution failure retires only applied actions and retains the remaining queue', () => {
	withControlledWorkers((workers) => {
		const replies: StudyReply[] = [];
		const client = createStudyClient((reply) => replies.push(reply));
		const growth = spyOn(ModuleStudy.prototype, 'setGrowth').mockImplementationOnce(() => {
			throw new Error('Transient failure');
		});
		try {
			client.start();
			client.send(session.view, { kind: 'parameter', key: 'suggestions', value: false });
			client.send(session.view, { kind: 'growth', value: true });
			const [worker] = workers;
			worker.reply();
			expect(replies.at(-1)).toMatchObject({
				ok: false,
				appliedActionId: 1,
				diagnostic: { message: 'Transient failure' }
			});
			client.send(session.view, { kind: 'parameter', key: 'basement', value: true });
			expect(worker.requests.at(-1)?.session.actions.map(({ id }) => id)).toEqual([2, 3]);
			worker.reply();
			expect(replies.at(-1)).toMatchObject({
				ok: true,
				appliedActionId: 3,
				snapshot: { parameters: { suggestions: false, basement: true } }
			});
		} finally {
			growth.mockRestore();
			client.close();
		}
	});
});
