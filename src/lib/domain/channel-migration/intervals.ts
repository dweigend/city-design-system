import { millimetersPerMeter, readPolylineBend } from '../../core/polyline';
import type { ChannelInterval, ChannelStep } from './types';

export function copyInterval(interval: ChannelInterval): ChannelInterval {
	return Object.freeze({ ...interval, from: interval.from.slice(), to: interval.to.slice() });
}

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

export function interpolateChannel(interval: ChannelInterval, year: number) {
	const { from, to, fromYear, toYear } = interval;
	const share = toYear === fromYear ? 0 : (year - fromYear) / (toYear - fromYear);
	const xy = Float64Array.from(from, (mm, i) => (mm + share * (to[i] - mm)) / millimetersPerMeter);
	const curvature = new Float64Array(xy.length / 2);
	for (let i = 2; i < xy.length - 2; i += 2) curvature[i / 2] = readPolylineBend(xy, i).curvature;
	return { xy, curvature };
}
