import { pack, storage, type SweepRecord, type VisitNode } from './buffers';
import type { SweepEvent, SweepGrid, SweepStep, SweepVisit } from './types';

const maximumEventOrdinal = /* Exact arithmetic: largest unsigned 16-bit index. */ 65535;

function readGrid(grid: SweepGrid): SweepGrid {
	const { origin, bearing, columns, rows, cell } = grid;
	if (
		![...origin, bearing, cell].every(Number.isFinite) ||
		!(cell > 0) ||
		!Number.isSafeInteger(columns) ||
		columns <= 0 ||
		!Number.isSafeInteger(rows) ||
		rows <= 0 ||
		!Number.isSafeInteger(columns * rows)
	)
		throw new RangeError('invalid-sweep-grid');
	return Object.freeze({ ...grid, origin: Object.freeze([...origin] as [number, number]) });
}

function crossingYear(from: number, to: number, a: number, b: number) {
	if (a === 0) return from;
	if (!Number.isFinite(a) || !Number.isFinite(b)) return to;
	return from + (to - from) * (-a / (b - a));
}

function inRange(index: number, maximum: number) {
	return Number.isInteger(index) && index >= 0 && index <= maximum;
}

function validateEvents(events: ReadonlyMap<number, SweepEvent> | undefined, size: number) {
	for (const [cell, { ordinal, share }] of events ?? []) {
		if (!inRange(cell, size - 1)) throw new RangeError('invalid-sweep-cell');
		if (!inRange(ordinal, maximumEventOrdinal) || !(share >= 0 && share <= 1))
			throw new RangeError('invalid-sweep-event');
	}
}

type Checkpoint = {
	visits: (VisitNode | undefined)[];
	deepest: Float64Array;
	previous: Float64Array;
	previousYear: number;
	active: Uint32Array;
	activeCount: number;
};

function createCheckpoint(size: number): Checkpoint {
	return {
		visits: new Array<VisitNode | undefined>(size).fill(undefined),
		deepest: new Float64Array(size).fill(Infinity),
		previous: new Float64Array(size).fill(Infinity),
		previousYear: -Infinity,
		active: new Uint32Array(size),
		activeCount: /* Exact arithmetic: an empty checkpoint contains no wet cells. */ 0
	};
}

function createRecorder(source: SweepGrid, checkpoint?: Checkpoint) {
	const grid = readGrid(source);
	const size = grid.rows * grid.columns;
	const start = checkpoint ?? createCheckpoint(size);
	const { visits, deepest, previous, active } = start;
	let { previousYear, activeCount } = start;

	function leave(cell: number, leaveYear: number, event?: SweepEvent) {
		const previousVisit = visits[cell];
		visits[cell] = {
			leaveYear,
			deepest: deepest[cell],
			event,
			previous: previousVisit,
			count: (previousVisit?.count ?? 0) + 1
		};
	}

	function addSparse(
		year: number,
		distances: ArrayLike<number>,
		cuts: ArrayLike<number>,
		occupied: Uint32Array
	) {
		for (let index = 0; index < activeCount; index++) {
			const cell = active[index];
			if (distances[cell] >= 0) {
				leave(cell, crossingYear(previousYear, year, previous[cell], distances[cell]));
				previous[cell] = Infinity;
			}
		}
		active.set(occupied);
		activeCount = occupied.length;
		for (const cell of occupied) {
			deepest[cell] = Math.min(deepest[cell], cuts[cell]);
			previous[cell] = distances[cell];
		}
	}

	function addDense(
		year: number,
		distances: ArrayLike<number>,
		cuts: ArrayLike<number>,
		events?: ReadonlyMap<number, SweepEvent>,
		beforeEvent?: ArrayLike<number>
	) {
		activeCount = /* Exact arithmetic: rebuild starts with an empty active list. */ 0;
		for (let cell = 0; cell < size; cell++) {
			const distance = distances[cell];
			const event = events?.get(cell);
			const wasCut = (beforeEvent?.[cell] ?? Infinity) < 0;
			if (distance < 0) active[activeCount++] = cell;
			if (distance < 0 || wasCut) deepest[cell] = Math.min(deepest[cell], cuts[cell]);
			if (distance >= 0) addDeparture(cell, distance, year, wasCut, event);
			previous[cell] = distance;
		}
	}

	function addDeparture(
		cell: number,
		distance: number,
		year: number,
		wasCut: boolean,
		event?: SweepEvent
	) {
		const before = previous[cell];
		if (event && (wasCut || before < 0)) leave(cell, year, { ...event });
		else if (before < 0) leave(cell, crossingYear(previousYear, year, before, distance));
	}

	return Object.freeze({
		/** Appends one strictly later sample. Input buffers can be reused after the call. */
		addStep(this: void, { year, distances, cuts, events, beforeEvent, occupied }: SweepStep) {
			if (
				!Number.isFinite(year) ||
				!(year > previousYear) ||
				distances.length !== size ||
				cuts.length !== size ||
				(beforeEvent && beforeEvent.length !== size)
			)
				throw new RangeError('invalid-sweep-step');
			validateEvents(events, size);
			if (occupied && !events && !beforeEvent) addSparse(year, distances, cuts, occupied);
			else addDense(year, distances, cuts, events, beforeEvent);
			previousYear = year;
		},
		/** Reads whether a cell has already been occupied, including its current visit. */
		hasSwept(this: void, cell: number) {
			return deepest[cell] < Infinity;
		},
		/** Forks the current visits and occupancy without replaying prior samples. */
		copy(this: void): SweepWriter {
			return createRecorder(grid, {
				visits: visits.slice(),
				deepest: deepest.slice(),
				previous: previous.slice(),
				previousYear,
				active: active.slice(),
				activeCount
			});
		},
		/** Freezes the completed visits in row-major compressed storage. */
		read(this: void) {
			return pack(grid, visits);
		}
	});
}

type SweepWriter = Readonly<{
	addStep: (this: void, step: SweepStep) => void;
	hasSwept: (this: void, cell: number) => boolean;
	copy: (this: void) => SweepWriter;
	read: (this: void) => SweepRecord;
}>;

export const SweepRecorder = Object.freeze({ create: (grid: SweepGrid) => createRecorder(grid) });

export function createSweepRecord(grid: SweepGrid, steps: Iterable<SweepStep>) {
	const recorder = createRecorder(grid);
	for (const step of steps) recorder.addStep(step);
	return recorder.read();
}

export function readSweep(record: SweepRecord, cell: number, year: number): SweepVisit | undefined {
	if (
		!Number.isInteger(cell) ||
		cell < 0 ||
		cell >= record.grid.rows * record.grid.columns ||
		!Number.isFinite(year)
	)
		return undefined;
	const buffers = storage.get(record);
	if (!buffers) throw new TypeError('invalid-sweep-record');
	const first = buffers.offsets[cell];
	let lower = first;
	let upper = buffers.offsets[cell + 1];
	while (lower < upper) {
		const middle = (lower + upper) >>> 1;
		if (buffers.leaveYear[middle] <= year) lower = middle + 1;
		else upper = middle;
	}
	if (lower === first) return undefined;
	const index = lower - 1;
	return {
		leaveYear: buffers.leaveYear[index],
		deepest: buffers.deepest[index],
		event: buffers.kind[index]
			? {
					ordinal: buffers.eventOrdinal[index],
					share: buffers.share[index]
				}
			: undefined
	};
}
