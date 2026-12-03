import { expect, test } from 'bun:test';
import { readLastPosition, readPosition, readPositionTime } from './positions';

const stepS = 0.05;

test('a duration that is no multiple of the step is reached exactly and held', () => {
	const durationS = 1.03;
	const last = readLastPosition(durationS, stepS);
	expect(last).toBe(21);
	expect(readPositionTime(last, durationS, stepS)).toBe(1.03);
	expect(readPositionTime(last - 1, durationS, stepS)).toBe(1);
	// The end shows as the last position, so a scrub to the end is not pulled back to 1.00.
	expect(readPosition(durationS, durationS, stepS)).toBe(last);
});

test('every position reads back from its own time', () => {
	for (const durationS of [1.03, 1.02, 0.01, 12, 24, 7.777]) {
		const last = readLastPosition(durationS, stepS);
		for (let position = 0; position <= last; position++) {
			const timeS = readPositionTime(position, durationS, stepS);
			expect(timeS).toBeLessThanOrEqual(durationS);
			expect(readPosition(timeS, durationS, stepS)).toBe(position);
		}
	}
});

test('whole durations keep one position per step, and times outside the timeline clamp', () => {
	expect(readLastPosition(12, stepS)).toBe(240);
	expect(readLastPosition(24, stepS)).toBe(480);
	expect(readPositionTime(60, 12, stepS)).toBe(3);
	expect(readPosition(3.01, 12, stepS)).toBe(60);
	expect(readPosition(-1, 12, stepS)).toBe(0);
	expect(readPosition(99, 12, stepS)).toBe(240);
});
