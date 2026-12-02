import { afterEach, beforeEach, expect, test } from 'bun:test';
import { openValleyWorker } from './valley-client';
import type { ValleyRequest } from './valley-job';
import type { ValleyReply } from './valley-wire';

class TestWorker {
	static instances: TestWorker[] = [];
	onmessage?: (event: MessageEvent<ValleyReply>) => void;
	onerror?: (event: Pick<ErrorEvent, 'message' | 'preventDefault'>) => void;
	requests: ValleyRequest[] = [];
	terminated = false;

	constructor() {
		TestWorker.instances.push(this);
	}

	postMessage(request: ValleyRequest) {
		this.requests.push(request);
	}

	terminate() {
		this.terminated = true;
	}

	reply(message: string) {
		this.onmessage?.(new MessageEvent('message', { data: { kind: 'error', message } }));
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

const initial = { seed: 1201, sinuosity: 1, relief: 0, runoff: 1 };
const latest = { ...initial, runoff: 1.5 };

test('reports only the latest worker reply error', () => {
	const errors: string[] = [];
	const worker = openValleyWorker(
		() => {},
		(message) => errors.push(message)
	);
	worker.request(initial);
	worker.request(latest);
	const [active] = TestWorker.instances;
	active.reply('superseded');
	expect(errors).toEqual([]);
	expect(active.requests).toEqual([initial, latest]);
	active.reply('latest');
	expect(errors).toEqual(['latest']);
	worker.close();
});

test('restarts a failed worker for the pending request and reports a repeated failure', () => {
	const errors: string[] = [];
	const worker = openValleyWorker(
		() => {},
		(message) => errors.push(message)
	);
	worker.request(initial);
	worker.request({ ...initial, runoff: 1.25 });
	worker.request(latest);
	const [active] = TestWorker.instances;
	active.crash('worker stopped');
	expect(active.terminated).toBe(true);
	expect(errors).toEqual([]);
	const replacement = TestWorker.instances[1];
	expect(replacement.requests).toEqual([latest]);
	active.reply('stale worker');
	expect(errors).toEqual([]);
	replacement.crash('replacement stopped');
	expect(replacement.terminated).toBe(true);
	expect(TestWorker.instances).toHaveLength(2);
	expect(errors).toEqual(['replacement stopped']);
	worker.close();
});
