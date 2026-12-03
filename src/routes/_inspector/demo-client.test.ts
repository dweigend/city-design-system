import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { defaults } from '../../config/inspector';
import { openDemoWorker } from './demo-client';
import type { DemoCommand, DemoFrameReply, DemoRun } from './demo-wire';

class TestPort {
	peer?: TestPort;
	onmessage?: (message: MessageEvent<unknown>) => void;

	postMessage(data: unknown) {
		this.peer?.onmessage?.(new MessageEvent('message', { data }));
	}

	close() {
		this.onmessage = undefined;
	}
}

class TestChannel {
	port1 = new TestPort();
	port2 = new TestPort();

	constructor() {
		this.port1.peer = this.port2;
		this.port2.peer = this.port1;
	}
}

class TestWorker {
	static instances: TestWorker[] = [];
	onerror?: (event: Pick<ErrorEvent, 'message' | 'preventDefault'>) => void;
	requests: DemoRun[] = [];
	cancellations: number[] = [];
	port?: TestPort;
	terminated = false;

	constructor() {
		TestWorker.instances.push(this);
	}

	postMessage(data: null, [port]: [TestPort]) {
		expect(data).toBeNull();
		this.port = port;
		port.onmessage = (event) => {
			const command = event.data as DemoCommand;
			if ('cancel' in command) this.cancellations.push(command.cancel);
			else this.requests.push(command);
		};
	}

	terminate() {
		this.terminated = true;
	}

	reply(revision: number, message: string) {
		this.port?.postMessage({ ok: false, revision, diagnostic: { message } });
	}

	loaded(revision: number) {
		this.port?.postMessage({ loaded: revision });
	}

	crash(message: string) {
		const event = new Event('error', { cancelable: true });
		this.onerror?.(Object.assign(event, { message }));
		expect(event.defaultPrevented).toBe(true);
	}
}

const originalWorker = globalThis.Worker;
const originalChannel = globalThis.MessageChannel;
beforeEach(() => {
	TestWorker.instances = [];
	globalThis.Worker = TestWorker as unknown as typeof Worker;
	globalThis.MessageChannel = TestChannel as unknown as typeof MessageChannel;
});
afterEach(() => {
	globalThis.Worker = originalWorker;
	globalThis.MessageChannel = originalChannel;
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

test('isolates edited sources and keeps a worker warm for repeated values', async () => {
	const client = openDemoWorker();
	const signal = new AbortController().signal;
	const first = client.request(initial, signal);
	const [worker] = TestWorker.instances;
	worker.reply(1, 'initial');
	await first;
	const edit = client.request({ ...initial, revision: 2, source: 'edited' }, signal);
	const firstEdit = TestWorker.instances[1];
	expect(worker.terminated).toBe(true);
	firstEdit.reply(2, 'edit');
	await edit;
	const slider = client.request({ ...latest, source: 'edited' }, signal);
	expect(TestWorker.instances).toHaveLength(2);
	firstEdit.reply(3, 'slider');
	await slider;
	const nextEdit = client.request({ ...initial, revision: 4, source: 'next edit' }, signal);
	const secondEdit = TestWorker.instances[2];
	expect(firstEdit.terminated).toBe(true);
	secondEdit.reply(4, 'edit');
	await nextEdit;
	const reset = client.request({ ...initial, revision: 5 }, signal);
	expect(secondEdit.terminated).toBe(true);
	TestWorker.instances[3].reply(5, 'reset');
	await reset;
	client.close();
});

test('starts the execution watchdog once after the current revision loads', async () => {
	const timers = spyOn(globalThis, 'setTimeout');
	const client = openDemoWorker();
	const signal = new AbortController().signal;
	try {
		const shipped = client.request(initial, signal);
		const [worker] = TestWorker.instances;
		expect(timers.mock.calls.at(-1)?.[1]).toBe(defaults.codeLoadTimeoutMs);
		worker.loaded(1);
		expect(timers.mock.calls.at(-1)?.[1]).toBe(defaults.codeLoadTimeoutMs);
		worker.reply(1, 'shipped');
		await shipped;

		const edited = client.request({ ...latest, source: 'edited' }, signal);
		const replacement = TestWorker.instances[1];
		timers.mockClear();
		replacement.loaded(2);
		expect(timers).not.toHaveBeenCalled();
		replacement.loaded(3);
		expect(timers.mock.calls.at(-1)?.[1]).toBe(defaults.codeExecutionTimeoutMs);
		replacement.loaded(3);
		expect(timers).toHaveBeenCalledTimes(1);
		replacement.reply(3, 'edited');
		await edited;
	} finally {
		client.close();
		timers.mockRestore();
	}
});

test('supersedes progressive detail through the private port and keeps the worker warm', async () => {
	const timers = spyOn(globalThis, 'setTimeout');
	const client = openDemoWorker();
	const signal = new AbortController().signal;
	const frames: string[] = [];
	try {
		const running = client
			.request({ ...initial, source: 'edited' }, signal, (frame) => {
				if (frame.stage) frames.push(frame.stage.label);
			})
			.catch((error: unknown) => error);
		const [worker] = TestWorker.instances;
		worker.loaded(initial.revision);
		const preview: DemoFrameReply = {
			ok: true,
			revision: initial.revision,
			inputs: {},
			frame: { kind: 'frame', input: {}, drawables: [], readings: [] },
			stage: { label: 'Preview', display: 'normal' },
			timing: { setupMs: 0, encodeMs: 0, drawMs: 0, triangles: 0 }
		};
		worker.port?.postMessage({ preview: { ...preview, revision: latest.revision } });
		expect(frames).toEqual([]);
		worker.port?.postMessage({ preview });
		expect(frames).toEqual(['Preview']);
		expect(timers.mock.calls.at(-1)?.[1]).toBe(defaults.codeDetailTimeoutMs);

		const plan = { ...latest, preset: 'city/plan', source: 'edited' };
		const newer = client.request(plan, signal);
		expect(worker.requests).toHaveLength(1);
		expect(worker.cancellations).toEqual([initial.revision]);
		worker.reply(initial.revision, 'Detail cancelled at a checkpoint');
		expect(worker.requests).toEqual([{ ...initial, source: 'edited' }, plan]);
		expect(worker.terminated).toBe(false);
		expect(await running).toHaveProperty('name', 'AbortError');
		worker.reply(latest.revision, 'latest');
		expect(await newer).toMatchObject({ ok: false, diagnostic: { message: 'latest' } });
	} finally {
		client.close();
		timers.mockRestore();
	}
});
