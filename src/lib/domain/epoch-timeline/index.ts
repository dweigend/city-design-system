/** Module: Maps presentation seconds to calendar years and dated state revisions. */

/** One stable revision address in a timeline. Negative years use astronomical year numbering. */
export type EpochMark<Id extends string = string> = Readonly<{
	id: Id;
	year: number;
	timeS: number;
}>;

/** Calendar location between two revisions. A provider can evolve state with the local share. */
export type EpochLocation<Id extends string = string> = Readonly<{
	year: number;
	timeS: number;
	from: EpochMark<Id>;
	to: EpochMark<Id>;
	share: number;
}>;

/**
 * Captures at least two unique marks starting at zero seconds, with strictly increasing
 * seconds and integer years. Reads clamp finite times to the timeline. Exact marks own
 * their boundary. Calendar years interpolate continuously, independent of presentation speed.
 * Invalid marks throw RangeError. Result marks are detached and frozen.
 */
export function createEpochTimeline<const Id extends string>(source: readonly EpochMark<Id>[]) {
	const first = source[0];
	if (source.length < 2 || first.timeS !== 0) throw new RangeError('invalid-epoch-start');
	const ids = new Set<string>();
	const marks = Object.freeze(
		source.map((mark, index) => {
			const previous = source[index - 1];
			if (
				!mark.id ||
				ids.has(mark.id) ||
				!Number.isSafeInteger(mark.year) ||
				!Number.isFinite(mark.timeS) ||
				(previous && (mark.timeS <= previous.timeS || mark.year <= previous.year))
			)
				throw new RangeError('invalid-epoch-mark');
			ids.add(mark.id);
			return Object.freeze({ ...mark });
		})
	);
	const durationS = marks[marks.length - 1].timeS;

	function read(seconds: number): EpochLocation<Id> {
		if (!Number.isFinite(seconds)) throw new RangeError('invalid-epoch-time');
		const timeS = Math.max(0, Math.min(durationS, seconds));
		const index = marks.findLastIndex((mark) => mark.timeS <= timeS);
		const from = marks[index];
		const to = marks[index + 1] ?? from;
		const share = to === from ? 0 : (timeS - from.timeS) / (to.timeS - from.timeS);
		return { from, to, timeS, share, year: from.year + (to.year - from.year) * share };
	}

	return Object.freeze({
		marks,
		durationS,
		loop: false,
		read,
		/** Reads a state from a caller-owned model at the same time used by Playhead and Transport. */
		sample<State>(timeS: number, evolve: (location: EpochLocation<Id>) => State): State {
			return evolve(read(timeS));
		}
	});
}
