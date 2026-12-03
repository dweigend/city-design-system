import { defineCurve } from '../../core/time-curve';
import { createFlowRun, createPulseTrain } from '../../domain/flow-run';
import { createScore, readScore } from '../../domain/motion-score';
import type { Drawable } from '../surface';
import { planMotion, projectFlowRun, type MotionBinding } from './index';

/** A cistern beside a 6 m water main. The cistern fills and drains once per 8 s loop, breathes a
 * glow twice, and the main carries two pulses per loop. */
export function motionExample() {
	const main = createFlowRun({
		id: 'main',
		points: [
			[0, 0, 0.5],
			[6, 0, 0.5]
		],
		segmentLengthM: 2
	});
	const fade = defineCurve(
		[
			{ at: 0, value: 1 },
			{ at: 1, value: 0, ease: 'linear' }
		],
		{ closed: false }
	);
	const score = createScore({
		durationS: 8,
		stillShare: 0.25,
		tracks: [
			{
				id: 'level',
				kind: 'cycle',
				curve: defineCurve([
					{ at: 0, value: 0 },
					{ at: 0.5, value: 1, ease: 'linear' }
				])
			},
			{
				id: 'breath',
				kind: 'cycle',
				laps: 2,
				curve: defineCurve([
					{ at: 0, value: 0 },
					{ at: 0.5, value: 1 }
				])
			},
			{
				id: 'supply',
				kind: 'flow',
				run: main,
				train: createPulseTrain({ spacingM: 8, lengthM: 4, profile: fade }),
				laps: 2
			}
		]
	});
	const drawables: Drawable[] = [
		{
			id: 'ground',
			color: '--paper-3',
			finish: 'matte',
			shape: { kind: 'box', center: [3, 0, -0.1], size: [12, 8, 0.2], rotation: 0 }
		},
		{
			id: 'cistern/water',
			color: '--cat-health-2',
			finish: 'matte',
			shape: { kind: 'box', center: [8, 0, 1.5], size: [2, 2, 3], rotation: 0 }
		},
		...projectFlowRun(main, { color: '--paper-3' })
	];
	const bindings: MotionBinding[] = [
		{ channel: 'fill', track: 'level', target: 'cistern', pivotM: 0 },
		{ channel: 'glow', track: 'breath', target: 'cistern/water', token: '--cat-health' },
		{ channel: 'flow', track: 'supply', token: '--cat-health', swell: 0.5 }
	];
	return { score, drawables, bindings };
}

/** The example read at its still share, two seconds into the loop. */
export function example() {
	const { score, drawables, bindings } = motionExample();
	const plan = planMotion(score, drawables, bindings);
	return plan.project(readScore(score, score.stillShare * score.durationS));
}
