import { createSession, type SessionOptions } from './session';

/** Adds a reactive snapshot to the session while sharing its methods and subscriptions. */
export function createDemoSession(options: SessionOptions) {
	const session = createSession(options, (next) => (snapshot = next));
	let snapshot = $state.raw(session.snapshot);
	return {
		...session,
		get snapshot() {
			return snapshot;
		}
	};
}

export type DemoSession = ReturnType<typeof createDemoSession>;
