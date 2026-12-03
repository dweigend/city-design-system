import { afterEach, beforeEach, expect, test } from 'bun:test';
import { openDemoWorker } from './demo-client';
import type { DemoRun, DemoReply } from './demo-wire';

class TestWorker {
	static instances: TestWorker[] = [];
	onmessage?: (event: MessageEvent<DemoReply>) => void;
	onerror?: (event: Pick<ErrorEvent, 'message' | 'preventDefault'>) => void;
	requests: DemoRun[] = [];
	terminated = false;

	constructor() {
		TestWorker.instances.push(this);
	}

	postMessage(request: DemoRun) {
		this.requests.push(request);
	}

	terminate() {
		this.terminated = true;
	}

	reply(revision: number, message: string) {
		this.onmessage?.(
			new MessageEvent('message', { data: { ok: false, revision, diagnostic: { message } } })
		);
	}

	crash(message: string) {
		const event = new Event('error', { cancelable: true });
		this.onerror?.(Object.assign(event, { message }));
		expect(event.defaultPrevented).toBe(true);
	}
}

const originalWorker = globalThis.Worker;
beforeEach(() => {
	TestWorker.instances = [];
	globalThis.Worker = TestWorker as unknown as typeof Worker;
});
afterEach(() => {
	globalThis.Worker = originalWorker;
});

const input = { seed: 1201, sinuosity: 1.15, relief: 0, runoff: 1 };
const inputKinds = { seed: 'number', sinuosity: 'number', relief: 'number', runoff: 'number' };
const initial = {
	preset: 'landscape/overview',
	values: input,
	inputKinds,
	revision: 1
} satisfies DemoRun;
const latest = {
	...initial,
	values: { ...input, runoff: 1.5 },
	revision: 3
} satisfies DemoRun;

test('coalesces jobs and ignores a reply with the wrong revision', async () => {
	const worker = openDemoWorker();
	const signal = new AbortController().signal;
	const first = worker.request(initial, signal).catch((error: unknown) => error);
	const last = worker.request(latest, signal).catch((error: unknown) => error);
	const [active] = TestWorker.instances;
	active.reply(latest.revision, 'wrong revision');
	expect(active.requests).toEqual([initial]);
	active.reply(initial.revision, 'superseded');
	expect(await first).toHaveProperty('name', 'AbortError');
	expect(active.requests).toEqual([initial, latest]);
	active.reply(latest.revision, 'latest');
	expect(await last).toMatchObject({ ok: false, diagnostic: { message: 'latest' } });
	worker.close();
});

test('restarts a failed worker for the latest pending job', async () => {
	const worker = openDemoWorker();
	const signal = new AbortController().signal;
	const first = worker.request(initial, signal).catch((error: unknown) => error);
	const middle = worker
		.request({ ...latest, revision: 2 }, signal)
		.catch((error: unknown) => error);
	const last = worker.request(latest, signal).catch((error: unknown) => error);
	const [active] = TestWorker.instances;
	active.crash('worker stopped');
	expect(await first).toEqual(new Error('worker stopped'));
	expect(await middle).toHaveProperty('name', 'AbortError');
	expect(active.terminated).toBe(true);
	const replacement = TestWorker.instances[1];
	expect(replacement.requests).toEqual([latest]);
	active.reply(latest.revision, 'stale worker');
	replacement.crash('replacement stopped');
	expect(await last).toEqual(new Error('replacement stopped'));
	expect(replacement.terminated).toBe(true);
	expect(TestWorker.instances).toHaveLength(2);
	worker.close();
});

test('skips an aborted queued job and keeps the warm worker', async () => {
	const worker = openDemoWorker();
	const controller = new AbortController();
	const first = worker
		.request(initial, new AbortController().signal)
		.catch((error: unknown) => error);
	const last = worker.request(latest, controller.signal).catch((error: unknown) => error);
	const [active] = TestWorker.instances;
	controller.abort();
	active.reply(initial.revision, 'superseded');
	expect(await first).toHaveProperty('name', 'AbortError');
	expect(await last).toHaveProperty('name', 'AbortError');
	expect(active.requests).toEqual([initial]);
	expect(active.terminated).toBe(false);
	worker.close();
});

test('uses the same warm worker for edits and replaces it on reset', async () => {
	const client = openDemoWorker();
	const signal = new AbortController().signal;
	const first = client.request(initial, signal);
	const [worker] = TestWorker.instances;
	worker.reply(1, 'initial');
	await first;
	const edit = client.request({ ...initial, revision: 2, source: 'edited' }, signal);
	expect(TestWorker.instances).toHaveLength(1);
	worker.reply(2, 'edit');
	await edit;
	const reset = client.request({ ...initial, revision: 3 }, signal);
	expect(worker.terminated).toBe(true);
	const replacement = TestWorker.instances[1];
	replacement.reply(3, 'reset');
	await reset;
	client.close();
});
