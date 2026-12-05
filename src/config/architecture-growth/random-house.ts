import { defineSettings, settingValues } from '../setting';

export const randomHouseSettings = defineSettings({
	compactStoreys: {
		value: [2, 4],
		unit: 'storeys',
		meaning: 'Inclusive compact house height range',
		rationale: 'Keeps low houses legible as a distinct form.'
	},
	clusterStoreys: {
		value: [6, 10],
		unit: 'storeys',
		meaning: 'Inclusive mid-rise cluster height range',
		rationale: 'Makes room for wings of different heights below the lead volume.'
	},
	towerStoreys: {
		value: [14, 28],
		unit: 'storeys',
		meaning: 'Inclusive grown tower height range',
		rationale: 'Leaves enough height for stepped cores and multiple docked plates.'
	},
	compactColumns: {
		value: [2, 5],
		unit: 'bays',
		meaning: 'Inclusive compact footprint size range',
		rationale: 'Allows both paired bays and wider low houses.'
	},
	clusterColumns: {
		value: [4, 8],
		unit: 'bays',
		meaning: 'Inclusive mid-rise footprint size range',
		rationale: 'Lets the footprint branch into several grounded wings.'
	},
	towerBranchStoreys: {
		value: [2, 6],
		unit: 'storeys',
		meaning: 'Inclusive height range for the base of a grown tower',
		rationale: 'Varies the podium and the height where the first plates appear.'
	},
	anchorPool: {
		value: 6,
		unit: 'bays',
		meaning: 'Maximum number of central plan columns eligible as the anchor',
		rationale:
			'Varies position and orientation without favoring thin cells clipped by the site edge.'
	},
	subdivisionChance: {
		value: 0.35,
		unit: 'probability',
		meaning: 'Chance of subdividing a carrier into parcel cells',
		rationale: 'Keeps both the carrier and finer parcel patterns in the draw.'
	},
	basementChance: {
		value: 0.45,
		unit: 'probability',
		meaning: 'Chance of adding an addressed basement',
		rationale: 'Shows both grade pads and foundations under a basement.'
	},
	stackChance: {
		value: 0.45,
		unit: 'probability',
		meaning: 'Chance of trying stacked bearings before the frame',
		rationale: 'Shows both structural systems while checking actual gravity paths.'
	},
	suggestionsChance: {
		value: 0.55,
		unit: 'probability',
		meaning: 'Chance of offering further connections',
		rationale: 'Keeps plausible connections discoverable on a share of houses.'
	},
	placementChance: {
		value: 0.7,
		unit: 'probability',
		meaning: 'Chance of keeping one fitted connection when available',
		rationale: 'Introduces visible passages while leaving some silhouettes plain.'
	}
});

export const randomHouse = settingValues(randomHouseSettings);
