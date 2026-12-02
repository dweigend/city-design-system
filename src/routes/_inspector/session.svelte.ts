import { createSession, type SessionOptions } from './session';

/** A Svelte view of the same session used by headless tests and route adapters. */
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
