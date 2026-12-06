import { millimetersPerMeter, readPolylineBend } from '../../core/polyline';
import { readCrossing } from './topology';
import type { ChannelHistory, ChannelInterval, ChannelStep } from './types';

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

export function stepInterval(steps: readonly ChannelStep[], year: number, history: ChannelHistory) {
	const index = Math.min(
		steps.length - 1,
		Math.floor((year - history.startYear) / history.stepYears)
	);
	const start = steps[index];
	const end = steps[index + 1] ?? start;
	return {
		from: start.nodesMm,
		to: end === start ? start.nodesMm : end.beforeCutMm,
		fromYear: start.year,
		toYear: end.year
	};
}

export function interpolateChannel(interval: ChannelInterval, year: number) {
	const { from, to, fromYear, toYear } = interval;
	const share = toYear === fromYear ? 0 : (year - fromYear) / (toYear - fromYear);
	let xy = Float64Array.from(from, (mm, i) => (mm + share * (to[i] - mm)) / millimetersPerMeter);
	// A crossing between accepted samples cannot appear on the active course.
	if (share > 0 && readCrossing(xy)) xy = Float64Array.from(from, (mm) => mm / millimetersPerMeter);
	const curvature = new Float64Array(xy.length / 2);
	for (let i = 2; i < xy.length - 2; i += 2) curvature[i / 2] = readPolylineBend(xy, i).curvature;
	return { xy, curvature };
}
