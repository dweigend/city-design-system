import { defaults } from '../../../config/channel-migration';
import { copyInterval, interpolateChannel, keyframes, stepInterval } from './intervals';
import { advance, cutChannel, uniformMm, validateOptions } from './migration';
import { readCrossing } from './topology';

import type {
	ChannelCutoff,
	ChannelHistory,
	ChannelInterval,
	ChannelMigrationOptions,
	ChannelState,
	ChannelStepContext,
	ChannelStep,
	Integration
} from './types';

const stored = new WeakMap<
	ChannelHistory,
	{
		integration: Integration;
		steps: readonly ChannelStep[];
		intervals: readonly ChannelInterval[];
		context?: ChannelStepContext;
	}
>();
const revision = /* Exact arithmetic: forecast integration and storage format. */ 1;

function copyCutoff({ id, year, ringMm, neck }: ChannelCutoff): ChannelCutoff {
	return Object.freeze({ id, year, ringMm: ringMm.slice(), neck });
}

function copyStep({ year, nodesMm, beforeCutMm, cutoffs }: ChannelStep): ChannelStep {
	const nodes = nodesMm.slice();
	return Object.freeze({
		year,
		nodesMm: nodes,
		beforeCutMm: beforeCutMm === nodesMm ? nodes : beforeCutMm.slice(),
		cutoffs: Object.freeze(cutoffs.map(copyCutoff))
	});
}

function prepareStepSink(
	{ migration, createStepContext, validateStep }: Integration,
	prior: readonly ChannelStep[],
	onStep?: ChannelMigrationOptions['onStep'],
	previousContext?: ChannelStepContext
) {
	const copy = previousContext?.copy?.();
	const context = copy ?? createStepContext?.();
	if (context && !copy) for (const step of prior) context.addStep(copyStep(step));
	return {
		context,
		forcing: context ? { ...migration, readResistance: context.readResistance } : migration,
		publish: (step: ChannelStep) => {
			if (validateStep) validateStep(copyStep(step));
			if (context) context.addStep(copyStep(step));
			if (onStep) onStep(copyStep(step));
		}
	};
}

function integrate(
	integration: Integration,
	prior: readonly ChannelStep[],
	throughYear: number,
	onStep?: ChannelMigrationOptions['onStep'],
	previousContext?: ChannelStepContext
): ChannelHistory {
	const { startYear, stepYears, migration, depth, keySteps } = integration;
	const count = (throughYear - startYear) / stepYears;
	if (!Number.isSafeInteger(count) || count < prior.length - 1 || count <= 0)
		throw new RangeError('invalid-years');
	const stop = Math.min(defaults.maximumSteps, count);
	const steps = [...prior];
	const cutoffs = steps.flatMap((step) => step.cutoffs);
	const { context, forcing, publish } = prepareStepSink(
		integration,
		prior,
		onStep,
		previousContext
	);
	for (let i = steps.length; i <= stop; i++) {
		const previous = steps[i - 1];
		const year = startYear + i * stepYears;
		const beforeCutMm = advance(previous.nodesMm, forcing, previous.year, stepYears);
		const { nodesMm, necks } = cutChannel(beforeCutMm, migration);
		const events = necks.map((neck, index): ChannelCutoff => ({
			...neck,
			id: `cutoff/${cutoffs.length + index}`,
			year
		}));
		const frame = { year, nodesMm, beforeCutMm, cutoffs: events };
		publish(frame);
		steps.push(frame);
		cutoffs.push(...events);
	}
	const intervals = keyframes(steps, keySteps);
	const history: ChannelHistory = Object.freeze({
		revision,
		startYear,
		anchorYear: startYear,
		endYear: startYear + stop * stepYears,
		width: migration.width,
		depth,
		stepYears,
		termination: stop === count ? 'complete' : 'step-limit',
		get intervals() {
			return Object.freeze(intervals.map(copyInterval));
		},
		get cutoffs() {
			return Object.freeze(cutoffs.map(copyCutoff));
		}
	});
	stored.set(history, { integration, intervals, steps, context });
	context?.onComplete?.(history);
	return history;
}

export function runChannelMigration({
	xy,
	width,
	depth,
	startYear,
	endYear,
	rate = defaults.migrationRateMPerYear,
	spacing = defaults.nodeSpacingM,
	stepYears = defaults.channelStepYears,
	keyIntervalYears = defaults.keyIntervalYears,
	readResistance,
	createStepContext,
	validateStep,
	onStep
}: ChannelMigrationOptions): ChannelHistory {
	const keySteps = validateOptions(
		width,
		depth,
		spacing,
		rate,
		startYear,
		endYear,
		stepYears,
		keyIntervalYears
	);
	const nodesMm = uniformMm(xy, spacing);
	if (nodesMm.length / 2 < defaults.minimumReachNodes) throw new RangeError('reach-too-short');
	if (readCrossing(nodesMm)) throw new RangeError('self-crossing-channel');
	const initial = { year: startYear, nodesMm, beforeCutMm: nodesMm, cutoffs: [] };
	if (validateStep) validateStep(copyStep(initial));
	if (onStep) onStep(copyStep(initial));
	return integrate(
		{
			migration: { width, rate, spacing, readResistance },
			startYear,
			stepYears,
			depth,
			keySteps,
			validateStep,
			createStepContext
		},
		[initial],
		endYear,
		onStep
	);
}

function storage(history: ChannelHistory) {
	const data = stored.get(history);
	if (!data) throw new TypeError('invalid-channel-history');
	return data;
}

export function runChannelContinuation(
	history: ChannelHistory,
	throughYear: number,
	onStep?: ChannelMigrationOptions['onStep']
): ChannelHistory {
	const { integration, steps, context } = storage(history);
	return integrate(integration, steps, throughYear, onStep, context);
}

export function readChannelSteps(history: ChannelHistory, visit: (step: ChannelStep) => void) {
	for (const step of storage(history).steps) visit(copyStep(step));
}

export function readChannel(history: ChannelHistory, year: number): ChannelState {
	if (!(year >= history.startYear && year <= history.endYear))
		throw new RangeError('outside-years');
	const { steps } = storage(history);
	const { xy, curvature } = interpolateChannel(stepInterval(steps, year, history), year);
	return Object.freeze({
		year,
		xy,
		curvature,
		oxbows: Object.freeze(history.cutoffs.filter((cutoff) => cutoff.year <= year))
	});
}
