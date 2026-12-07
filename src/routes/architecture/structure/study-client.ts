import type { LatticeVariant } from '../../../lib/domain/city-volume';
import type { StudyContext, StudyReply, StudyRequest, StudyResult } from './study-messages';

export type StudyStatus =
	{ kind: 'loading' } | { kind: 'ready'; result: StudyResult } | { kind: 'error'; message: string };

export function createStudyClient(
	readContext: (value: StudyContext) => void,
	readStock: (value: Extract<StudyReply, { kind: 'stock' }>['stock']) => void
) {
	const worker = new Worker(new URL('./study.worker.ts', import.meta.url), { type: 'module' });
	const studies = new Map<string, StudyResult>();
	let serial = 0;
	let pending: { id: number; key: string; publish: (state: StudyStatus) => void } | undefined;
	let unavailable = false;
	worker.onmessage = ({ data }: MessageEvent<StudyReply>) => {
		if (data.kind === 'context') {
			readContext(data.context);
			return;
		}
		if (data.kind === 'stock') {
			readStock(data.stock);
			return;
		}
		if (pending?.id !== data.id) return;
		const { key, publish } = pending;
		pending = undefined;
		if (data.kind === 'error') {
			publish({ kind: 'error', message: data.message });
			return;
		}
		studies.set(key, data.result);
		publish({ kind: 'ready', result: data.result });
	};
	const failed = { kind: 'error', message: 'Worker unavailable.' } as const;
	worker.onerror = () => {
		unavailable = true;
		pending?.publish(failed);
		pending = undefined;
	};

	return {
		request(lattice: LatticeVariant, wholeTown: boolean, publish: (state: StudyStatus) => void) {
			const key = `${wholeTown}/${lattice}`;
			const cached = studies.get(key);
			if (cached) {
				publish({ kind: 'ready', result: cached });
				return;
			}
			if (unavailable) {
				publish(failed);
				return;
			}
			const id = ++serial;
			pending = { id, key, publish };
			publish({ kind: 'loading' });
			worker.postMessage({ kind: 'build', id, lattice, wholeTown } satisfies StudyRequest);
			return () => {
				if (pending?.id !== id) return;
				pending = undefined;
				worker.postMessage({ kind: 'cancel', id } satisfies StudyRequest);
			};
		},
		dispose() {
			pending = undefined;
			worker.terminate();
		}
	};
}
