import { defaults } from '../../../config/channel-migration';
import { millimetersPerMeter, readPolylineBend, encodeMillimeters } from '../../core/polyline';
import { intervalAt, keyframes } from './intervals';
import { advance, cutNecks, uniformMm } from './migration';

import type {
	ChannelCutoff,
	ChannelHistory,
	ChannelInterval,
	ChannelMigrationOptions,
	ChannelState,
	ChannelStep,
	Integration
} from './types';

const stored = new WeakMap<
	ChannelHistory,
	{ integration: Integration; steps: readonly ChannelStep[]; intervals: readonly ChannelInterval[] }
>();
const revision = /* Exact arithmetic: first forecast format revision. */ 1;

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

function integrate(
	integration: Integration,
	prior: readonly ChannelStep[],
	throughYear: number,
	onStep?: ChannelMigrationOptions['onStep']
): ChannelHistory {
	const { startYear, stepYears, migration, depth, keySteps, validateStep } = integration;
	const count = (throughYear - startYear) / stepYears;
	if (!Number.isSafeInteger(count) || count < prior.length - 1 || count <= 0)
		throw new RangeError('invalid-years');
	const stop = Math.min(defaults.maximumSteps, count);
	const steps = [...prior];
	const cutoffs = steps.flatMap((step) => step.cutoffs);
	for (let i = steps.length; i <= stop; i++) {
		const previous = steps[i - 1];
		const year = startYear + i * stepYears;
		const beforeCutMm = advance(previous.nodesMm, migration, previous.year, stepYears);
		const { nodesMm, necks } = cutNecks(beforeCutMm, migration);
		const events = necks.map((neck, index): ChannelCutoff => ({
			...neck,
			id: `cutoff/${cutoffs.length + index}`,
			year
		}));
		const frame = { year, nodesMm, beforeCutMm, cutoffs: events };
		if (validateStep) validateStep(copyStep(frame));
		if (onStep) onStep(copyStep(frame));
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
			return Object.freeze(
				intervals.map((interval) =>
					Object.freeze({
						...interval,
						from: interval.from.slice(),
						to: interval.to.slice()
					})
				)
			);
		},
		get cutoffs() {
			return Object.freeze(cutoffs.map(copyCutoff));
		}
	});
	stored.set(history, { integration, intervals, steps });
	return history;
}

function validateOptions(
	width: number,
	depth: number,
	spacing: number,
	rate: number,
	startYear: number,
	endYear: number,
	stepYears: number,
	keyIntervalYears: number
) {
	const keySteps = keyIntervalYears / stepYears;
	const count = (endYear - startYear) / stepYears;
	if (
		!Number.isFinite(startYear) ||
		![keySteps, count].every((n) => Number.isSafeInteger(n) && n > 0)
	)
		throw new RangeError('invalid-years');
	if (
		![width, depth, spacing, stepYears].every((value) => Number.isFinite(value) && value > 0) ||
		!Number.isFinite(rate) ||
		rate < 0
	)
		throw new RangeError('invalid-migration-parameters');
	const widthMm = encodeMillimeters(width);
	if (widthMm <= 0 || !Number.isSafeInteger(2 * widthMm * widthMm))
		throw new RangeError('invalid-migration-parameters');
	return keySteps;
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
			validateStep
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
	const { integration, steps } = storage(history);
	return integrate(integration, steps, throughYear, onStep);
}

export function readChannelSteps(history: ChannelHistory, visit: (step: ChannelStep) => void) {
	for (const step of storage(history).steps) visit(copyStep(step));
}

export function readChannel(history: ChannelHistory, year: number): ChannelState {
	if (!(year >= history.startYear && year <= history.endYear))
		throw new RangeError('outside-years');
	const { intervals } = storage(history);
	const { from, to, fromYear, toYear } = intervalAt(intervals, year);
	const share = toYear === fromYear ? 0 : (year - fromYear) / (toYear - fromYear);
	const xy = Float64Array.from(from, (mm, i) => (mm + share * (to[i] - mm)) / millimetersPerMeter);
	const curvature = new Float64Array(xy.length / 2);
	for (let i = 2; i < xy.length - 2; i += 2) curvature[i / 2] = readPolylineBend(xy, i).curvature;
	return Object.freeze({
		year,
		xy,
		curvature,
		oxbows: Object.freeze(history.cutoffs.filter((cutoff) => cutoff.year <= year))
	});
}
