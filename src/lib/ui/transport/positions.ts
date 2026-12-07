/** Index of the last scrub position of a timeline. Positions are whole indices: whole steps from
 * zero, then the duration itself, so a duration that is no multiple of the step is still reached. */
export function readLastPosition(durationS: number, stepS: number): number {
	return Math.max(1, Math.round(durationS / stepS));
}

/** Time in seconds of a position. The last position is the duration exactly. */
export function readPositionTime(position: number, durationS: number, stepS: number): number {
	return position >= readLastPosition(durationS, stepS) ? durationS : position * stepS;
}

/** The position that shows a time. A position always reads back from its own time. */
export function readPosition(timeS: number, durationS: number, stepS: number): number {
	const last = readLastPosition(durationS, stepS);
	if (timeS >= durationS) return last;
	return Math.min(last, Math.max(0, Math.round(timeS / stepS)));
}
