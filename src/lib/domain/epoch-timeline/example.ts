import { createEpochTimeline } from './index';

export function example() {
	const timeline = createEpochTimeline([
		{ id: 'early-channel', year: -4000, timeS: 0 },
		{ id: 'settlement', year: 2000, timeS: 6 }
	]);
	return timeline.sample(3, ({ year }) => year);
}
