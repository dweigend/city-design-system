import type { ChannelInterval, ChannelStep } from './types';

export function keyframes(
	steps: readonly ChannelStep[],
	keySteps: number
): readonly ChannelInterval[] {
	const intervals: ChannelInterval[] = [];
	let start = steps[0];
	for (let i = 1; i < steps.length; i++) {
		const frame = steps[i];
		const isCutoff = frame.cutoffs.length > 0;
		const isLast = i === steps.length - 1;
		if (!isCutoff && !isLast && i % keySteps !== 0) continue;
		intervals.push({
			fromYear: start.year,
			toYear: frame.year,
			from: start.nodesMm,
			to: frame.beforeCutMm
		});
		start = frame;
		if (isCutoff && isLast)
			intervals.push({
				fromYear: frame.year,
				toYear: frame.year,
				from: frame.nodesMm,
				to: frame.nodesMm
			});
	}
	return intervals;
}

export function intervalAt(intervals: readonly ChannelInterval[], year: number) {
	let lower = 0;
	let upper = intervals.length;
	while (lower + 1 < upper) {
		const middle = (lower + upper) >>> 1;
		if (intervals[middle].fromYear <= year) lower = middle;
		else upper = middle;
	}
	return intervals[lower];
}
