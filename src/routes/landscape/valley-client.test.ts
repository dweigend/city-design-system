import { afterEach, beforeEach, expect, test } from 'bun:test';
import { openValleyWorker } from './valley-client';
import type { ValleyJob, ValleyReply } from './valley-wire';

class TestWorker {
	static instances: TestWorker[] = [];
	onmessage?: (event: MessageEvent<ValleyReply>) => void;
	onerror?: (event: Pick<ErrorEvent, 'message' | 'preventDefault'>) => void;
	requests: ValleyJob[] = [];
	terminated = false;

	constructor() {
		TestWorker.instances.push(this);
	}

	postMessage(request: ValleyJob) {
		this.requests.push(request);
	}

	terminate() {
		this.terminated = true;
	}

	reply(revision: number, message: string) {
		this.onmessage?.(new MessageEvent('message', { data: { kind: 'error', revision, message } }));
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
const initial = { job: 'preset', preset: 'overview', input, revision: 1 } satisfies ValleyJob;
const latest = {
	job: 'standard',
	input: { ...input, runoff: 1.5 },
	revision: 3
} satisfies ValleyJob;

test('coalesces jobs and ignores a reply with the wrong revision', async () => {
	const worker = openValleyWorker();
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
	expect(await last).toEqual(new Error('latest'));
	worker.close();
});

test('restarts a failed worker for the latest pending job', async () => {
	const worker = openValleyWorker();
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
	const worker = openValleyWorker();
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
