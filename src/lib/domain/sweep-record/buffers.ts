import type { SweepGrid, SweepVisit } from './types';

type Buffers = {
	offsets: Uint32Array;
	leaveYear: Float64Array;
	deepest: Float32Array;
	kind: Uint8Array;
	share: Float32Array;
	eventOrdinal: Uint16Array;
};

export type SweepRecord = Readonly<Buffers & { grid: SweepGrid }>;

export const storage = new WeakMap<SweepRecord, Buffers>();

/** Immutable per-cell chronology, newest first. Recorder copies share completed visits. */
export type VisitNode = Readonly<SweepVisit & { previous?: VisitNode; count: number }>;

export function pack(grid: SweepGrid, visits: readonly (VisitNode | undefined)[]): SweepRecord {
	const size = visits.reduce((count, cell) => count + (cell?.count ?? 0), 0);
	const buffers = {
		offsets: new Uint32Array(visits.length + 1),
		leaveYear: new Float64Array(size),
		deepest: new Float32Array(size),
		kind: new Uint8Array(size),
		share: new Float32Array(size),
		eventOrdinal: new Uint16Array(size)
	};
	let offset = 0;
	for (let cell = 0; cell < visits.length; cell++) {
		buffers.offsets[cell] = offset;
		const latest = visits[cell];
		offset += latest?.count ?? 0;
		let index = offset;
		for (let visit = latest; visit; visit = visit.previous) {
			index--;
			buffers.leaveYear[index] = visit.leaveYear;
			buffers.deepest[index] = visit.deepest;
			if (visit.event) {
				buffers.kind[index] = 1;
				buffers.share[index] = visit.event.share;
				buffers.eventOrdinal[index] = visit.event.ordinal;
			}
		}
	}
	buffers.offsets[visits.length] = offset;
	const record = Object.freeze({
		grid,
		get offsets() {
			return buffers.offsets.slice();
		},
		get leaveYear() {
			return buffers.leaveYear.slice();
		},
		get deepest() {
			return buffers.deepest.slice();
		},
		get kind() {
			return buffers.kind.slice();
		},
		get share() {
			return buffers.share.slice();
		},
		get eventOrdinal() {
			return buffers.eventOrdinal.slice();
		}
	});
	storage.set(record, buffers);
	return record;
}
