import { millimetersPerMeter, readPolylineBend } from '../../core/polyline';
import { readCrossing } from './topology';
import { required } from '../../core/invariant';
import { readEntry, type Journal } from './journal';
import { resolveStepPosition } from './step-position';
import type { ChannelHistory, ChannelInterval, ChannelStep } from './types';

export function copyInterval(interval: ChannelInterval): ChannelInterval {
	return Object.freeze({ ...interval, from: interval.from.slice(), to: interval.to.slice() });
}

export function stepInterval(steps: Journal<ChannelStep>, year: number, history: ChannelHistory) {
	const index = Math.min(
		steps.length - 1,
		Math.floor(resolveStepPosition(year, history.startYear, history.stepYears))
	);
	const candidate = required(readEntry(steps, index), 'channel step');
	const following = readEntry(steps, index + 1);
	// The arithmetic index is an estimate. Stored years decide which side of a cutoff owns the query.
	const [start, end] =
		following && following.year <= year
			? [
					following,
					readEntry(
						steps,
						index + /* Exact arithmetic: the successor of the following step. */ 2
					) ?? following
				]
			: candidate.year <= year
				? [candidate, following ?? candidate]
				: [required(readEntry(steps, index - 1), 'preceding channel step'), candidate];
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
