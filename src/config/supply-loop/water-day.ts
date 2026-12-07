import { defineSettings } from '../setting';

export const waterDaySettings = defineSettings({
	supplyWaterDemandM3h: {
		value: 1,
		unit: 'm³/h',
		meaning: 'Peak water demand per served house',
		principle: 'CITY-10'
	},
	supplyRoofRunoffM3h: {
		value: 3,
		unit: 'm³/h',
		meaning: 'Peak inflow at a connected roof store',
		principle: 'CITY-10'
	},
	supplyDayHours: {
		value: 24,
		unit: 'h',
		meaning: 'Simulated hours in a loop',
		principle: 'CITY-9'
	}
});
