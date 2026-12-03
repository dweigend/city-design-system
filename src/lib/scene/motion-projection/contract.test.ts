import { expect, test } from 'bun:test';
import { defineCurve } from '../../core/time-curve';
import { createFlowRun, createPulseTrain } from '../../domain/flow-run';
import { createScore, readScore, type ScoreObservation } from '../../domain/motion-score';
import type { Drawable } from '../surface';
import {
	createMotionPlayer,
	planMotion,
	projectFlowRun,
	type MotionBinding,
	type MotionPlayerState
} from './index';
import { example, motionExample } from './example';

test('projects one reading onto fill, glow and flow without touching geometry', () => {
	const { score, drawables, bindings } = motionExample();
	const shown = planMotion(score, drawables, bindings).project(readScore(score, 2));
	expect(example()).toEqual(shown);
	expect(shown.map(({ id }) => id)).toEqual(drawables.map(({ id }) => id));
	expect(shown.every(({ shape }, index) => shape === drawables[index].shape)).toBe(true);
	// Two seconds in: the cistern is half full and at the top of its breath.
	expect(shown[1].vertical).toEqual({ scale: 0.5, pivot: 0 });
	expect(shown[1].colorMix).toEqual({ token: '--cat-health', amount: 1 });
	// The head is 4 m along the main: a quarter and three quarters lit, the third segment dark.
	expect(shown.slice(2).map(({ colorMix }) => colorMix?.amount)).toEqual([0.25, 0.75, undefined]);
	expect(shown.slice(2).map(({ vertical }) => vertical)).toEqual([
		{ scale: 1.125, pivot: 0.5 },
		{ scale: 1.375, pivot: 0.5 },
		undefined
	]);
	// Unbound and resting parts are the caller's own objects.
	expect(shown[0]).toBe(drawables[0]);
	expect(shown[4]).toBe(drawables[4]);
});

test('keeps references for parts that did not move, so the stage restyles only the rest', () => {
	const { score, drawables, bindings } = motionExample();
	const plan = planMotion(score, drawables, bindings);
	expect(plan.boundCount).toBe(4);
	const early = plan.project(readScore(score, 1.5));
	expect(plan.project(readScore(score, 1.5))).toBe(early);
	const later = plan.project(readScore(score, 2));
	expect(later).not.toBe(early);
	// The third segment is dark at both times; the cistern moved.
	expect(later[4]).toBe(early[4]);
	expect(later[1]).not.toBe(early[1]);
	expect(later[0]).toBe(early[0]);
});

const box = (id: string, extra: Partial<Drawable> = {}): Drawable => ({
	id,
	color: '--paper-3',
	finish: 'matte',
	shape: { kind: 'box', center: [0, 0, 1], size: [2, 2, 2], rotation: 0 },
	...extra
});

/** A one-second bounded score whose single track reads its own time. */
function dial() {
	const rise = defineCurve(
		[
			{ at: 0, value: 0 },
			{ at: 1, value: 1, ease: 'linear' }
		],
		{ closed: false }
	);
	return createScore({
		durationS: 1,
		loop: false,
		tracks: [{ id: 'dial', kind: 'cycle', curve: rise }]
	});
}

function projectAt(drawable: Drawable, binding: MotionBinding, value: number) {
	const score = dial();
	return planMotion(score, [drawable], [binding]).project(readScore(score, value))[0];
}

test('each channel maps a value to one retained property', () => {
	const part = box('lift');
	const aim = { track: 'dial', target: 'lift' };
	expect(projectAt(part, { ...aim, channel: 'lift', distanceM: 4 }, 0.5).vertical).toEqual({
		scale: 1,
		pivot: 0,
		offset: 2
	});
	expect(projectAt(part, { ...aim, channel: 'fade', span: [0.25, 1] }, 0.5).fillAlpha).toBe(0.625);
	expect(projectAt(part, { ...aim, channel: 'fill', pivotM: 0 }, 0).visible).toBe(false);
	expect(
		projectAt(part, { ...aim, channel: 'fill', pivotM: 0, span: [0.5, 1] }, 0).vertical
	).toEqual({ scale: 0.5, pivot: 0 });
	const sweep = { ...aim, channel: 'reveal', from: [0, 0, 0], to: [10, 0, 0] } as const;
	expect(projectAt(part, sweep, 0.5).section).toEqual({ normal: [1, 0, 0], constant: -5 });
	expect(projectAt(part, sweep, 1)).toBe(part);
	const sail = box('lift', { warp: { fill: [1, 0], amount: 0 } });
	expect(projectAt(sail, { ...aim, channel: 'warp', amount: 2 }, 0.5).warp).toEqual({
		fill: [1, 0],
		amount: 1
	});
	expect(projectAt(part, { ...aim, channel: 'glow', token: '--signal' }, 0)).toBe(part);
});

test('a flow laid over a conduit hides its dark segments and leaves risers unswollen', () => {
	const riser = createFlowRun({
		id: 'riser',
		points: [
			[0, 0, 0],
			[0, 0, 4]
		],
		segmentLengthM: 2
	});
	const score = createScore({
		durationS: 4,
		tracks: [
			{
				id: 'rise',
				kind: 'flow',
				run: riser,
				train: createPulseTrain({ spacingM: 4, lengthM: 2 })
			}
		]
	});
	const plan = planMotion(score, projectFlowRun(riser, { color: '--paper-3', widthM: 0.4 }), [
		{ channel: 'flow', track: 'rise', token: '--cat-health', swell: 1, rest: 'hidden' }
	]);
	// One and a half seconds in the head is 1.5 m up: the lower segment is lit, the upper dark.
	const [lower, upper] = plan.project(readScore(score, 1.5));
	expect(lower.colorMix?.amount).toBeGreaterThan(0);
	expect(lower.vertical).toBeUndefined();
	expect(lower.visible).toBeUndefined();
	expect(upper.visible).toBe(false);
});

test('rejects bindings that name no track, the wrong kind of track or no drawable', () => {
	const { score, drawables } = motionExample();
	const plan = (binding: MotionBinding) => () => planMotion(score, drawables, [binding]);
	expect(plan({ channel: 'lift', track: 'tide', target: 'cistern', distanceM: 1 })).toThrow(
		'unknown-track: tide'
	);
	expect(plan({ channel: 'lift', track: 'supply', target: 'cistern', distanceM: 1 })).toThrow(
		'track-kind-mismatch: supply'
	);
	expect(plan({ channel: 'flow', track: 'level', token: '--signal' })).toThrow(
		'track-kind-mismatch: level'
	);
	expect(plan({ channel: 'lift', track: 'level', target: 'cister', distanceM: 1 })).toThrow(
		'unbound-target: cister'
	);
	expect(plan({ channel: 'warp', track: 'level', target: 'ground' })).toThrow(
		'missing-warp: ground'
	);
	expect(() =>
		planMotion(score, drawables.slice(0, 2), [
			{ channel: 'flow', track: 'supply', token: '--signal' }
		])
	).toThrow('unbound-target: main');
});

function createFixture(options: { reducedMotion: boolean; autoplay?: boolean }) {
	const { score } = motionExample();
	const clock = { ms: 1000 };
	const observations: ScoreObservation[] = [];
	const states: MotionPlayerState[] = [];
	const player = createMotionPlayer({
		score,
		...options,
		now: () => clock.ms,
		onObservation: (observation) => observations.push(observation),
		onState: (state) => states.push(state)
	});
	return { player, clock, observations, states };
}

test('plays on the stage loop, caps the frame rate and never skips ahead', () => {
	const { player, clock, observations } = createFixture({ reducedMotion: false });
	const { work } = player.read();
	expect(player.read()).toMatchObject({ playing: true, running: true, timeS: 0 });
	expect(observations).toEqual([]);
	// A callback 5 ms after the last frame is not due: the loop stays alive without a reading.
	clock.ms += 5;
	expect(work?.run()).toBe(true);
	expect(observations).toHaveLength(0);
	clock.ms += 11;
	expect(work?.run()).toBe(true);
	expect(observations).toHaveLength(1);
	expect(player.read().timeS).toBe(0.016);
	// Five seconds in the background advance the score by one capped interval only.
	clock.ms += 5000;
	expect(work?.run()).toBe(true);
	expect(player.read().timeS).toBeCloseTo(0.116, 10);
	expect(observations[1]).toEqual(player.readObservation());
});

test('holds the 60 Hz cap over three seconds on 60, 75 and 120 Hz displays', () => {
	for (const displayHz of [60, 75, 120]) {
		const { player, clock, observations } = createFixture({ reducedMotion: false });
		const { work } = player.read();
		const startMs = clock.ms;
		for (let frame = 1; frame <= displayHz * 3; frame++) {
			clock.ms = startMs + (frame * 1000) / displayHz;
			expect(work?.run()).toBe(true);
		}
		// A faster display skips callbacks instead of playing faster; a 60 Hz display skips none.
		expect(observations).toHaveLength(180);
		expect(player.read().timeS).toBeCloseTo(3, 9);
	}
});

test('pausing and hiding stop the frame work; resuming hands out a new one without a jump', () => {
	const { player, clock, observations } = createFixture({ reducedMotion: false });
	const first = player.read().work;
	player.pause();
	expect(player.read()).toMatchObject({ playing: false, running: false, work: undefined });
	clock.ms += 100;
	expect(first?.run()).toBe(false);
	expect(observations).toHaveLength(0);

	player.play();
	const second = player.read().work;
	expect(second).toBeDefined();
	expect(second).not.toBe(first);
	clock.ms += 20;
	expect(second?.run()).toBe(true);
	expect(player.read().timeS).toBe(0.02);

	player.setVisible(false);
	expect(player.read()).toMatchObject({ playing: true, running: false, work: undefined });
	expect(second?.run()).toBe(false);
	clock.ms += 60_000;
	player.setVisible(true);
	const third = player.read().work;
	clock.ms += 20;
	expect(third?.run()).toBe(true);
	expect(player.read().timeS).toBe(0.04);
});

test('scrubbing reports a reading while paused, and the rate scales played time', () => {
	const { player, clock, observations, states } = createFixture({
		reducedMotion: false,
		autoplay: false
	});
	expect(player.read()).toMatchObject({ playing: false, work: undefined });
	player.setTime(6);
	expect(observations).toHaveLength(1);
	expect(observations[0].values.level).toBe(0.5);
	expect(states.at(-1)).toMatchObject({ timeS: 6, share: 0.75, playing: false });
	player.setRate(2);
	player.play();
	clock.ms += 50;
	player.read().work?.run();
	expect(player.read().timeS).toBe(6.1);
});

test('reduced motion rests on the still share and moves only on request', () => {
	const { player, clock, observations } = createFixture({ reducedMotion: true });
	expect(player.read()).toMatchObject({
		playing: false,
		running: false,
		reducedMotion: true,
		timeS: 2,
		work: undefined
	});
	expect(player.readObservation().values.breath).toBe(1);
	player.play();
	clock.ms += 20;
	expect(player.read().work?.run()).toBe(true);
	expect(observations).toHaveLength(1);
	player.delete();
	expect(player.read().work).toBeUndefined();
});

test('a bounded score stops its own frame work at the end', () => {
	const score = dial();
	const clock = { ms: 0 };
	const player = createMotionPlayer({
		score,
		reducedMotion: false,
		now: () => clock.ms,
		onObservation: () => {}
	});
	const { work } = player.read();
	// Sixteen frames of 62.5 ms sum to the one-second score without rounding.
	for (let frame = 0; frame < 15; frame++) {
		clock.ms += 62.5;
		expect(work?.run()).toBe(true);
	}
	clock.ms += 62.5;
	expect(work?.run()).toBe(false);
	expect(player.read()).toMatchObject({ playing: false, running: false, timeS: 1 });
});
