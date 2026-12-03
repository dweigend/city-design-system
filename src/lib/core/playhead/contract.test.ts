import { expect, test } from 'bun:test';
import { Playhead } from './index';
import { example } from './example';

test('a loop wraps and counts laps, stays while paused and scrubs without playing', () => {
	const { wrapped, scrubbed, resumed } = example();
	expect(wrapped).toMatchObject({ timeS: 3, lapCount: 1, share: 0.25, playing: true });
	// Five paused seconds move nothing; the scrub sets the time and keeps the lap count.
	expect(scrubbed).toMatchObject({ timeS: 1.5, lapCount: 1, playing: false, ended: false });
	expect(resumed).toMatchObject({ timeS: 2, playing: true });
	expect(Object.isFrozen(resumed)).toBe(true);
});

test('a bounded playhead stops on its end and restarts from the beginning', () => {
	const reveal = Playhead.create({ durationS: 4, loop: false, playing: true });
	expect(reveal.advance(3)).toBe(true);
	expect(reveal.advance(3)).toBe(false);
	expect(reveal.read()).toMatchObject({ timeS: 4, share: 1, playing: false, ended: true });
	reveal.setTime(-2);
	expect(reveal.read()).toMatchObject({ timeS: 0, ended: false });
	reveal.setTime(9);
	reveal.setPlaying(true);
	expect(reveal.read()).toMatchObject({ timeS: 0, playing: true });
});

test('a snapshot continues exactly like the uninterrupted run', () => {
	const steps = [0.016, 0.017, 0.4, 5, 0.033, 7.25];
	const whole = Playhead.create({ durationS: 3, rate: 1.5, playing: true });
	for (const step of steps) whole.advance(step);

	const first = Playhead.create({ durationS: 3, rate: 1.5, playing: true });
	for (const step of steps.slice(0, 3)) first.advance(step);
	const continued = Playhead.create(first.read());
	for (const step of steps.slice(3)) continued.advance(step);

	expect(continued.read()).toEqual(whole.read());
	expect(whole.read().lapCount).toBe(6);
});

test('rate scales the supplied interval and scrubbing wraps into a loop', () => {
	const playhead = Playhead.create({ durationS: 10, rate: 2, playing: true });
	playhead.advance(2);
	expect(playhead.read().timeS).toBe(4);
	playhead.setRate(0.5);
	playhead.advance(2);
	expect(playhead.read().timeS).toBe(5);
	playhead.setTime(-2.5);
	expect(playhead.read()).toMatchObject({ timeS: 7.5, lapCount: 0 });
	playhead.setTime(10);
	expect(playhead.read().timeS).toBe(0);
});

test('rejects invalid durations, rates, intervals and times', () => {
	expect(() => Playhead.create({ durationS: 0 })).toThrow('invalid-duration');
	expect(() => Playhead.create({ durationS: 1, rate: 0 })).toThrow('invalid-rate');
	expect(() => Playhead.create({ durationS: 1, lapCount: 1.5 })).toThrow('invalid-lap-count');
	const playhead = Playhead.create({ durationS: 1 });
	expect(() => playhead.advance(-1)).toThrow('invalid-delta');
	expect(() => playhead.advance(NaN)).toThrow('invalid-delta');
	expect(() => playhead.setTime(Infinity)).toThrow('non-finite-time');
	expect(() => playhead.setRate(-1)).toThrow('invalid-rate');
});
