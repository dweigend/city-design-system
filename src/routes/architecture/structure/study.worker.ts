import { townStudy } from './study';
import type { StudyReply, StudyRequest } from './study-messages';

type BuildRequest = Extract<StudyRequest, { kind: 'build' }>;

let study: ReturnType<typeof townStudy> | undefined;
let sentContext = false;
let sentStock = false;
let active: number | undefined;

function send(reply: StudyReply) {
	self.postMessage(reply);
}

function build({ id, lattice, wholeTown }: BuildRequest) {
	active = id;
	try {
		const town = (study ??= townStudy());
		if (!sentContext) {
			send({ kind: 'context', context: town.context() });
			sentContext = true;
		}
		const steps = town.buildSteps(lattice, wholeTown);
		function advance() {
			if (active !== id) return;
			try {
				const next = steps.next();
				if (!next.done) {
					// Return to the worker event loop between blocks so a pending selection can cancel.
					setTimeout(advance, 0);
					return;
				}
				if (wholeTown && !sentStock) {
					send({ kind: 'stock', stock: town.stock() });
					sentStock = true;
				}
				send({ kind: 'result', id, result: next.value });
			} catch (error) {
				fail(id, error);
			}
		}
		advance();
	} catch (error) {
		fail(id, error);
	}
}

function fail(id: number, error: unknown) {
	send({ kind: 'error', id, message: error instanceof Error ? error.message : String(error) });
}

self.onmessage = ({ data }: MessageEvent<StudyRequest>) => {
	if (data.kind === 'build') build(data);
	else if (active === data.id) active = undefined;
};
