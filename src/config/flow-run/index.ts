import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	flowSegmentLengthM: {
		value: 1.5,
		unit: 'm',
		meaning: 'Default target length of one segment along a flow run',
		bounds: { exclusiveMin: 0 },
		rationale:
			'Short enough that a pulse of a few meters reads as a moving gradient, long enough to keep a district conduit to tens of parts.'
	},
	flowPulseAttackShare: {
		value: 0.2,
		unit: 'share of pulse length',
		meaning: 'Share of a pulse, from its head, over which the default profile rises to full',
		bounds: { exclusiveMin: 0, exclusiveMax: 1 },
		rationale:
			'A short leading rise keeps the head from popping from segment to segment while the long fade reads as a tail.'
	}
});

export const defaults = settingValues(settings);
