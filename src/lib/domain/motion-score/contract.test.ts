import { expect, test } from 'bun:test';
import { defineCurve } from '../../core/time-curve';
import { createFlowRun, createPulseTrain } from '../flow-run';
import { createScore, readScore, readScoreLane } from './index';
import { example } from './example';

test('reads every track at one time and gates the flow by its pump', () => {
	const { score, observation } = example();
	// Six seconds in: the basin is full, the pump runs and a head sits 1 m into the main.
	expect(observation.timeS).toBe(6);
	expect(observation.share).toBe(0.375);
	expect(observation.values).toEqual({ basin: 1, pump: 1 });
	expect(observation.flows.drain.intensities).toEqual([1, 0, 0, 0.5, 1, 0, 0]);
	expect(observation.flows.drain.heads.map(({ distanceM }) => distanceM)).toEqual([1, 9]);
	// Two seconds in the basin is still rising and the pump is off, so the main is dark.
	const early = readScore(score, 2);
	expect(early.values).toEqual({ basin: 0.75, pump: 0 });
	expect(early.flows.drain.intensities).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

test('the same time gives the same state, on every lap of the loop', () => {
	const { score, observation } = example();
	expect(readScore(score, 6)).toEqual(observation);
	expect(readScore(score, 6 + 16)).toEqual(observation);
	expect(readScore(score, 6 - 32)).toEqual(observation);
});

test('resolves labels, laps and the pulse speed that closes the loop', () => {
	const { score } = example();
	expect(score.tracks.map(({ id, label, laps }) => [id, label, laps])).toEqual([
		['basin', 'Basin level', 1],
		['pump', 'pump', 2],
		['drain', 'drain', 3]
	]);
	// Three pulses 8 m apart leave the source in 16 s.
	const drain = score.tracks[2];
	expect(drain.kind === 'flow' && drain.speedMPerS).toBe(1.5);
	expect(score.stillShare).toBe(0.375);
	expect(Object.isFrozen(score.tracks)).toBe(true);
});

test('draws a track as a lane across the loop', () => {
	const { score } = example();
	expect(readScoreLane(score, 'pump', 8)).toEqual([0, 0, 1, 1, 0, 0, 1, 1, 0]);
	// The flow lane shows the first segment: lit as a head leaves while the pump runs.
	expect(readScoreLane(score, 'drain', 8)).toEqual([0, 0, 0, 1, 0, 0, 0.75, 0, 0]);
	expect(() => readScoreLane(score, 'tide', 8)).toThrow('unknown-track');
	expect(() => readScoreLane(score, 'pump', 0)).toThrow('invalid-sample-count');
});

test('a bounded score clamps time and ends on the last value of an open curve', () => {
	const rise = defineCurve(
		[
			{ at: 0, value: 0 },
			{ at: 1, value: 4, ease: 'linear' }
		],
		{ closed: false }
	);
	const reveal = createScore({
		durationS: 8,
		loop: false,
		tracks: [{ id: 'storeys', kind: 'cycle', curve: rise }]
	});
	expect([-3, 0, 2, 8, 20].map((timeS) => readScore(reveal, timeS).values.storeys)).toEqual([
		0, 0, 1, 4, 4
	]);
	expect(readScore(reveal, 20).timeS).toBe(8);
	expect(readScoreLane(reveal, 'storeys', 2)).toEqual([0, 2, 4]);
});

const ramp = defineCurve(
	[
		{ at: 0, value: 0 },
		{ at: 1, value: 1, ease: 'linear' }
	],
	{ closed: false }
);

test('an open curve starts again on every lap, and a bounded score ends on its last key', () => {
	const tracks = [{ id: 'saw', kind: 'cycle', curve: ramp, laps: 2 }] as const;
	const loop = createScore({ durationS: 1, tracks });
	// Three quarters through the loop the ramp is halfway up its second lap.
	expect([0, 0.25, 0.5, 0.75].map((timeS) => readScore(loop, timeS).values.saw)).toEqual([
		0, 0.5, 0, 0.5
	]);
	const once = createScore({ durationS: 1, loop: false, tracks });
	expect([0.25, 0.5, 0.75, 1, 3].map((timeS) => readScore(once, timeS).values.saw)).toEqual([
		0.5, 0, 0.5, 1, 1
	]);
	expect(readScoreLane(once, 'saw', 4)).toEqual([0, 0.5, 0, 0.5, 1]);
	expect(readScoreLane(loop, 'saw', 4)).toEqual([0, 0.5, 0, 0.5, 0]);
});

test('any track id is an own key of a reading, even a name the object prototype owns', () => {
	const score = createScore({
		durationS: 4,
		tracks: [
			{ id: '__proto__', kind: 'cycle', curve: ramp },
			{ id: 'constructor', kind: 'cycle', curve: ramp }
		]
	});
	const { values, flows } = readScore(score, 1);
	expect(Object.entries(values)).toEqual([
		['__proto__', 0.25],
		['constructor', 0.25]
	]);
	expect(Object.getPrototypeOf(values)).toBeNull();
	expect(Object.getPrototypeOf(flows)).toBeNull();
	expect(readScoreLane(score, '__proto__', 2)).toEqual([0, 0.5, 0]);
});

test('a flow lane reads the source-side segment, also for a backward train', () => {
	const run = createFlowRun({
		id: 'return',
		points: [
			[0, 0, 0],
			[6, 0, 0]
		],
		segmentLengthM: 2
	});
	const back = createPulseTrain({ spacingM: 8, lengthM: 4, direction: 'backward' });
	const score = createScore({
		durationS: 8,
		tracks: [
			{ id: 'pump', kind: 'cycle', curve: ramp },
			{ id: 'return', kind: 'flow', run, train: back, gain: 'pump' }
		]
	});
	const lane = readScoreLane(score, 'return', 8);
	// A backward train leaves from the last point, so the lane follows the last segment.
	const source = run.segments.length - 1;
	const read = (timeS: number) => readScore(score, timeS).flows.return.intensities[source];
	expect(lane).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0].map(read));
	expect(Math.max(...lane)).toBeGreaterThan(0);
	expect(lane).not.toEqual(
		[0, 1, 2, 3, 4, 5, 6, 7, 0].map((timeS) => readScore(score, timeS).flows.return.intensities[0])
	);
});

test('rejects scores whose tracks cannot be addressed or closed', () => {
	const curve = defineCurve([{ at: 0, value: 1 }]);
	const track = { id: 'a', kind: 'cycle', curve } as const;
	expect(() => createScore({ durationS: 0, tracks: [] })).toThrow('invalid-duration');
	expect(() => createScore({ durationS: 4, tracks: [track, track] })).toThrow('duplicate-track');
	expect(() => createScore({ durationS: 4, tracks: [{ ...track, laps: 1.5 }] })).toThrow(
		'invalid-laps'
	);
	expect(() => createScore({ durationS: 4, stillShare: 2, tracks: [] })).toThrow(
		'invalid-still-share'
	);
	const { score } = example();
	const drain = score.tracks[2];
	if (drain.kind !== 'flow') throw new Error('Expected the flow track');
	expect(() =>
		createScore({ durationS: 4, tracks: [{ ...drain, gain: 'missing' }, track] })
	).toThrow('unknown-gain');
	expect(() => readScore(score, NaN)).toThrow('non-finite-time');
});
