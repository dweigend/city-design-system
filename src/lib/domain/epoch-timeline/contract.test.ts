import { expect, test } from 'bun:test';
import { Playhead } from '../../core/playhead';
import { createScore, readScore } from '../motion-score';
import { createEpochTimeline } from './index';

const marks = [
	{ id: 'valley', year: -6000, timeS: 0 },
	{ id: 'floodplain', year: -2000, timeS: 2 },
	{ id: 'town', year: 1955, timeS: 3 }
];

test('maps one bounded clock to evolving years and exact revision boundaries', () => {
	const timeline = createEpochTimeline(marks);
	const clock = Playhead.create(timeline);
	clock.setPlaying(true);
	clock.advance(1);
	expect(timeline.read(clock.read().timeS)).toMatchObject({ year: -4000, share: 0.5 });
	expect(timeline.sample(2, ({ from }) => from.id)).toBe('floodplain');
	expect(timeline.read(10)).toMatchObject({ year: 1955, share: 0 });
	expect(timeline.read(-10).from.id).toBe('valley');
});

test('rejects duplicate IDs, equal dates, and unordered presentation times', () => {
	for (const change of [{ id: 'valley' }, { year: -6000 }, { timeS: 0 }])
		expect(() => createEpochTimeline([marks[0], { ...marks[1], ...change }])).toThrow();
});

test('uses the same bounded seconds as a companion motion score', () => {
	const epochs = createEpochTimeline(marks);
	const score = createScore({ durationS: epochs.durationS, loop: epochs.loop, tracks: [] });
	const clock = Playhead.create(score);
	clock.setTime(2.5);
	const observed = readScore(score, clock.read().timeS);
	expect(epochs.read(observed.timeS)).toMatchObject({ share: 0.5, year: -22.5 });
});
