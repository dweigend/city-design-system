import { createEpochTimeline } from '$lib/domain/epoch-timeline';
import { Valley, type ValleySettings } from '$lib/domain/valley';
import { foundingYear } from './growth';

export const epochs = [
	{ id: 'raised-valley', year: -6199, timeS: 0, label: 'Upland valley' },
	{ id: 'widening-channel', year: -2799, timeS: 1, label: 'Widening channel' },
	{ id: 'floodplain', year: 750, timeS: 2, label: 'Floodplain' },
	{ id: 'settlement', year: foundingYear, timeS: 3, label: 'First settlement' }
] as const;

export const valleyTimeline = createEpochTimeline(epochs);
export const geologicalEpochs = epochs.slice(0, -1);

const settingsByEpoch = {
	'raised-valley': { sinuosity: 1.14, relief: 0.15, runoff: 0.8 },
	'widening-channel': { sinuosity: 1.17, relief: 0.1, runoff: 0.9 },
	floodplain: { sinuosity: 1.16, relief: 0.05, runoff: 1 }
} as const satisfies Record<Exclude<(typeof epochs)[number]['id'], 'settlement'>, ValleySettings>;

/** The first landscape model for these epochs. It shares the settlement seed and world frame. */
export function readEpochValley(seed: number, timeS: number, current: Valley) {
	return valleyTimeline.sample(timeS, ({ from, to, share }) => {
		if (from.id === 'settlement') return current;
		const left = settingsByEpoch[from.id];
		const right = to.id === 'settlement' ? current.parameters : settingsByEpoch[to.id];
		const sample = (key: keyof ValleySettings) => left[key] + (right[key] - left[key]) * share;
		return Valley.create({
			seed,
			parameters: {
				sinuosity: sample('sinuosity'),
				relief: sample('relief'),
				runoff: sample('runoff')
			}
		});
	});
}

export function formatStoryYear(year: number) {
	return year <= 0 ? `${1 - year} BCE` : String(year);
}
