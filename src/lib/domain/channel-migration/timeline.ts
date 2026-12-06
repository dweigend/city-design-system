import { append, createJournal, readJournal, readLast, type Journal } from './journal';
import type { ChannelCutoff, ChannelInterval, ChannelStep } from './types';

export type Timeline = Readonly<{
	steps: Journal<ChannelStep>;
	cutoffs: Journal<ChannelCutoff>;
	intervals: Journal<ChannelInterval>;
	key: ChannelStep;
}>;

export function createTimeline(anchor: ChannelStep): Timeline {
	return {
		steps: append(createJournal(), anchor),
		cutoffs: createJournal(),
		intervals: createJournal(),
		key: anchor
	};
}

function interval(start: ChannelStep, end: ChannelStep): ChannelInterval {
	const from = start.nodesMm;
	const to = start === end ? from : end.beforeCutMm;
	return { fromYear: start.year, toYear: end.year, from, to };
}

export function appendStep(timeline: Timeline, step: ChannelStep, keySteps: number): Timeline {
	const { steps, cutoffs, intervals, key } = timeline;
	const isKey = step.cutoffs.length > 0 || steps.length % keySteps === 0;
	return {
		steps: append(steps, step),
		cutoffs: step.cutoffs.reduce(append, cutoffs),
		intervals: isKey ? append(intervals, interval(key, step)) : intervals,
		key: isKey ? step : key
	};
}

export function* readIntervals({ steps, intervals, key }: Timeline): Iterable<ChannelInterval> {
	yield* readJournal(intervals);
	const last = readLast(steps);
	if (last !== key || last.cutoffs.length > 0) yield interval(key, last);
}
