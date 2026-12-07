import { defaults } from '../../../config/channel-migration';
import { copyInterval, interpolateChannel, stepInterval } from './intervals';
import { advance, cutChannel, uniformMm, validateOptions } from './migration';
import { readCrossing } from './topology';
import { readJournal, readLast } from './journal';
import { appendStep, createTimeline, readIntervals, type Timeline } from './timeline';
import { resolveStepPosition } from './step-position';

import type {
	ChannelCutoff,
	ChannelHistory,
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
		timeline: Timeline;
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
	prior: Timeline,
	onStep?: ChannelMigrationOptions['onStep'],
	previousContext?: ChannelStepContext
) {
	const copy = previousContext?.copy?.();
	const context = copy ?? createStepContext?.();
	if (context && !copy)
		for (const step of readJournal(prior.steps)) context.addStep(copyStep(step));
	return {
		context,
		forcing: context ? { ...migration, readResistance: context.readResistance } : migration,
		publish: (step: ChannelStep, previous: Int32Array) => {
			if (validateStep) validateStep(copyStep(step), previous.slice());
			if (context) context.addStep(copyStep(step));
			if (onStep) onStep(copyStep(step));
		}
	};
}

function integrate(
	integration: Integration,
	prior: Timeline,
	throughYear: number,
	onStep?: ChannelMigrationOptions['onStep'],
	previousContext?: ChannelStepContext
): ChannelHistory {
	const { startYear, stepYears, migration, depth, keySteps } = integration;
	const count = resolveStepPosition(throughYear, startYear, stepYears);
	if (!Number.isSafeInteger(count) || count < prior.steps.length - 1 || count <= 0)
		throw new RangeError('invalid-years');
	const stop = Math.min(defaults.maximumSteps, count);
	let timeline = prior;
	const { context, forcing, publish } = prepareStepSink(
		integration,
		prior,
		onStep,
		previousContext
	);
	for (let i = timeline.steps.length; i <= stop; i++) {
		const previous = readLast(timeline.steps);
		const year = startYear + i * stepYears;
		const beforeCutMm = advance(previous.nodesMm, forcing, previous.year, stepYears);
		const { nodesMm, necks } = cutChannel(beforeCutMm, migration);
		const events = necks.map((neck, index): ChannelCutoff => ({
			...neck,
			id: `cutoff/${timeline.cutoffs.length + index}`,
			year
		}));
		const frame = { year, nodesMm, beforeCutMm, cutoffs: events };
		publish(frame, previous.nodesMm);
		timeline = appendStep(timeline, frame, keySteps);
	}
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
			return Object.freeze(Array.from(readIntervals(timeline), copyInterval));
		},
		get cutoffs() {
			return Object.freeze(Array.from(readJournal(timeline.cutoffs), copyCutoff));
		}
	});
	stored.set(history, { integration, timeline, context });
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
		createTimeline(initial),
		endYear,
		onStep
	);
}

export function readStorage(history: ChannelHistory) {
	const data = stored.get(history);
	if (!data) throw new TypeError('invalid-channel-history');
	return data;
}

export function runChannelContinuation(
	history: ChannelHistory,
	throughYear: number,
	onStep?: ChannelMigrationOptions['onStep']
): ChannelHistory {
	const { integration, timeline, context } = readStorage(history);
	return integrate(integration, timeline, throughYear, onStep, context);
}

export function readChannelSteps(history: ChannelHistory, visit: (step: ChannelStep) => void) {
	for (const step of readJournal(readStorage(history).timeline.steps)) visit(copyStep(step));
}

function boundReadYear(history: ChannelHistory, year: number, lastIndex: number) {
	const { startYear, endYear, stepYears } = history;
	if (year >= startYear && year <= endYear) return year;
	const position = resolveStepPosition(year, startYear, stepYears);
	if (year < startYear && position === 0) return startYear;
	if (year > endYear && position === lastIndex) return endYear;
	throw new RangeError('outside-years');
}

export function readChannel(history: ChannelHistory, year: number): ChannelState {
	const { steps } = readStorage(history).timeline;
	const sampleYear = boundReadYear(history, year, steps.length - 1);
	const { xy, curvature } = interpolateChannel(
		stepInterval(steps, sampleYear, history),
		sampleYear
	);
	return Object.freeze({
		year: sampleYear,
		xy,
		curvature,
		oxbows: Object.freeze(history.cutoffs.filter((cutoff) => cutoff.year <= sampleYear))
	});
}
