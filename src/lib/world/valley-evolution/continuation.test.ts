import { readChannel, runChannelContinuation } from '../../domain/channel-migration';
import { beforeAll, expect, test } from 'bun:test';
import { Valley, type Valley as ValleyData } from '../../domain/valley';
import { createValleyEvolution } from './index';
import { oxbowFixture } from './cutoff-fixture.evidence';

let valley: ValleyData;
let evolution: ReturnType<typeof createValleyEvolution>;
beforeAll(() => {
	valley = Valley.create({ seed: 1201 });
	evolution = createValleyEvolution({ valley, endYear: 500 });
});

test('resuming a world forecast replays the swept resistance and preserves complete year reads', () => {
	const short = createValleyEvolution({ valley, endYear: 25 });
	const record = short.record.leaveYear;
	const resumed = short.advance(500);
	expect(short.history.endYear).toBe(25);
	expect(short.record.leaveYear).toEqual(record);
	expect(runChannelContinuation(short.history, 500).intervals).toEqual(evolution.history.intervals);
	expect(resumed.history.intervals).toEqual(evolution.history.intervals);
	expect(readChannel(resumed.history, 500)).toEqual(readChannel(evolution.history, 500));
	expect(resumed.record).toEqual(evolution.record);

	const expected = evolution.readYear(500);
	const actual = resumed.readYear(500);
	expect(actual.course).toEqual(expected.course);
	expect(actual.reaches).toEqual(expected.reaches);
	expect(actual.lakes).toEqual(expected.lakes);
	const field = new Float32Array(evolution.fieldLength);
	const resumedField = new Float32Array(resumed.fieldLength);
	evolution.readField(500, field);
	resumed.readField(500, resumedField);
	expect(resumedField).toEqual(field);

	const oxbow = oxbowFixture(valley, 500);
	const oxbowResume = oxbowFixture(valley, 25).advance(500);
	expect(oxbowResume.events).toEqual(oxbow.events);
	expect(oxbowResume.record).toEqual(oxbow.record);
	expect(oxbow.readYear(100).lakes.length).toBeGreaterThan(0);
	expect(oxbowResume.readYear(100).lakes).toEqual(oxbow.readYear(100).lakes);
	expect(oxbowResume.readYear(500).lakes).toEqual(oxbow.readYear(500).lakes);
});
