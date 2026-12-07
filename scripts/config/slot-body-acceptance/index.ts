import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	slotHouseSeeds: {
		value: [7, 23, 42, 87, 293, 777, 1861, 2026],
		unit: 'uint32',
		meaning: 'Fixed seeds for baseline slot/body acceptance',
		rationale: 'Keeps the house variants reproducible across runs.'
	},
	slotHouseChangeSeed: {
		value: 293,
		unit: 'uint32',
		meaning: 'Seed used as the control for four parameter changes',
		rationale: 'The drawn square footprint distinguishes the non-square grid variant.'
	},
	slotHouseCellM: {
		value: 5,
		unit: 'm',
		meaning: 'Plan cell size of the slot/body house',
		rationale: 'A regular bay leaves room to show both setback and partial fill.'
	},
	slotHouseStoreyM: {
		value: 3,
		unit: 'm',
		meaning: 'Storey height of the slot/body house',
		rationale: 'Keeps Z fill legible at the scale of a small house.'
	},
	slotHouseMinBays: {
		value: 2,
		unit: 'count',
		meaning: 'Smallest side of the slot/body house in bays',
		rationale: 'Leaves a buildable plan cell on both sides of the grid origin.'
	},
	slotHouseMaxBays: {
		value: 4,
		unit: 'count',
		meaning: 'Largest number of bays along either side of the acceptance house',
		rationale: 'Varies the outline while keeping the house compact.'
	}
});

export const house = settingValues(settings);
