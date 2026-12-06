import type { Drawable } from '$lib/scene/surface';

type OpenRow = Readonly<{ part: number; row: number; offset: number }>;

/**
 * Opens rows in frame order and closes them at the first missing or reordered frame. An opening
 * stores source index, birth, and the row to insert before (-1 appends). A closing stores the
 * bitwise complement of the row index and its exclusive death. Row indices follow opening order.
 */
export function createTimedPartEncoder() {
	let count = 0;
	let pending: number[] = [];
	let open: OpenRow[] = [];

	function add(part: number, born: number, before = -1) {
		pending.push(part, born, before);
		return count++;
	}

	function close(row: number, died: number) {
		pending.push(~row, died);
	}

	return {
		capture(indices: readonly number[], time: number) {
			const available = new Map<number, OpenRow[]>();
			for (let i = open.length - 1; i >= 0; i--) {
				const entry = open[i];
				const matches = available.get(entry.part);
				if (matches) matches.push(entry);
				else available.set(entry.part, [entry]);
			}
			const retained = new Set<number>();
			let lastOffset = -1;
			const matches = indices.map((part) => {
				const rows = available.get(part);
				while (rows?.length && rows[rows.length - 1].offset <= lastOffset) rows.pop();
				const match = rows?.pop();
				if (match) {
					lastOffset = match.offset;
					retained.add(match.row);
				}
				return match;
			});
			for (const { row } of open) if (!retained.has(row)) close(row, time);

			let nextRetained = -1;
			const anchors = matches.map(() => -1);
			for (let i = matches.length - 1; i >= 0; i--) {
				const match = matches[i];
				if (match) nextRetained = match.row;
				else anchors[i] = nextRetained;
			}
			open = indices.map((part, offset) => ({
				part,
				offset,
				row: matches[offset]?.row ?? add(part, time, anchors[offset])
			}));
		},
		/** A separately delivered geological epoch occupies a reserved interval. */
		captureInterval(indices: readonly number[], born: number, died: number) {
			for (const part of indices) close(add(part, born), died);
		},
		drain(): Int32Array<ArrayBuffer> {
			const changes = Int32Array.from(pending);
			pending = [];
			return changes;
		}
	};
}

type TimedPart = Drawable & { time: NonNullable<Drawable['time']> };
type TimedRow = {
	part: number;
	drawable: TimedPart;
	previous?: TimedRow;
	next?: TimedRow;
};

export function createTimedParts() {
	const drawables: TimedPart[] = [];
	const sources: number[] = [];
	const rows: TimedRow[] = [];
	let first: TimedRow | undefined;
	let last: TimedRow | undefined;

	function insert(part: number, drawable: TimedPart, before: number) {
		const next = rows[before];
		const previous = next ? next.previous : last;
		const row = { part, drawable, previous, next };
		if (previous) previous.next = row;
		else first = row;
		if (next) next.previous = row;
		else last = row;
		rows.push(row);
	}

	return {
		drawables,
		sources,
		append(changes: Int32Array, read: (part: number) => Drawable) {
			if (!changes.length) return;
			for (let i = 0; i < changes.length;) {
				const part = changes[i++];
				const time = changes[i++];
				if (part >= 0) {
					insert(part, { ...read(part), time: { born: time } }, changes[i++]);
				} else {
					const row = rows[~part];
					row.drawable = { ...row.drawable, time: { born: row.drawable.time.born, died: time } };
				}
			}
			let index = 0;
			for (let row = first; row; row = row.next) {
				drawables[index] = row.drawable;
				sources[index++] = row.part;
			}
		}
	};
}
