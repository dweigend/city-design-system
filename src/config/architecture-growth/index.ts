import { defineSettings, joinSettings, settingValues } from '../setting';
import { randomHouseSettings } from './random-house';
import { externalStairSettings } from './external-stair';

export { randomHouse } from './random-house';
export { externalStair } from './external-stair';

/** Bounds on the work requested by the core growth operation and the form of the grown tower. */
const growthSettings = defineSettings({
	foundationDepthM: {
		value: 0.65,
		unit: 'm',
		meaning: 'Thickness of the bearing pad beneath the lowest occupied storey',
		principle: 'FORM-14',
		rationale: 'The pad reads as a compact foundation beside a full-height basement.'
	},
	columnFootingWidthM: {
		value: 1.2,
		unit: 'm',
		meaning: 'Side length of a pad carrying an exposed frame foot',
		principle: 'FORM-8',
		rationale: 'Distinguishes an individual bearing pad from the continuous ground footprint.'
	},
	minSteps: {
		value: 0,
		unit: 'count',
		meaning: 'Smallest number of growth steps',
		rationale: 'Zero steps passes the manual occupancy through.'
	},
	maxSteps: {
		value: 32,
		unit: 'count',
		meaning: 'Largest number of growth steps along the core',
		rationale: 'Covers the sandbox tower range with one step per storey.'
	},
	maxCoreSlenderness: {
		value: 7.5,
		unit: 'ratio',
		meaning: 'Largest ratio of tower height to the equivalent width of its core footprint',
		principle: 'FORM-2',
		bounds: { exclusiveMin: 0 }
	},
	coreSetbackTiers: {
		value: 3,
		unit: 'count',
		meaning: 'Height tiers of a multi-bay core, from the anchor bay outward',
		principle: 'MAT-6',
		bounds: { min: 1 }
	},
	coreSetbackStoreys: {
		value: 3,
		unit: 'storeys',
		meaning: 'Height step between two neighbouring core tiers',
		principle: 'MAT-6',
		bounds: { min: 0 }
	},
	dockGapStoreys: {
		value: 2,
		unit: 'storeys',
		meaning: 'Free storeys between the top of the base and the first docked plate',
		principle: 'FORM-4',
		bounds: { min: 0 }
	},
	dockIntervalStoreys: {
		value: 6,
		unit: 'storeys',
		meaning: 'Storeys from one docked plate to the next along the core',
		principle: 'FORM-4',
		bounds: { min: 1 }
	},
	dockStoreys: {
		value: 2,
		unit: 'storeys',
		meaning: 'Height of one docked plate',
		principle: 'FORM-4',
		bounds: { min: 1 }
	},
	dockTopClearanceStoreys: {
		value: 2,
		unit: 'storeys',
		meaning: 'Free core storeys above the highest docked plate',
		rationale: 'The core stays the tallest, clearest line of the silhouette.',
		bounds: { min: 0 }
	},
	dockSpanColumns: {
		value: 2,
		unit: 'count',
		meaning: 'Plan bays one docked plate spans beside the core',
		rationale: 'A plate reads as a slab across the core face, not as a single box.',
		bounds: { min: 1 }
	},
	dockTurn: {
		value: 0.38,
		unit: 'ratio',
		meaning: 'Share of the core ring a docked plate turns from the plate below',
		rationale: 'Close to the golden section, so plates spread around the core without repeats.',
		bounds: { exclusiveMin: 0, max: 1 }
	}
});

export const settings = joinSettings(growthSettings, randomHouseSettings, externalStairSettings);
const values = settingValues(growthSettings);
export const growthStepRange = Object.freeze({ min: values.minSteps, max: values.maxSteps });

/** Compact bearing pad below the lowest addressed storey, in meters (FORM-14). */
export const { columnFootingWidthM, foundationDepthM } = values;

/** Proportion, setbacks and docked plates of a grown tower (FORM-2, FORM-4). */
export const towerForm = Object.freeze({
	maxCoreSlenderness: values.maxCoreSlenderness,
	coreSetbackTiers: values.coreSetbackTiers,
	coreSetbackStoreys: values.coreSetbackStoreys,
	dockGapStoreys: values.dockGapStoreys,
	dockIntervalStoreys: values.dockIntervalStoreys,
	dockStoreys: values.dockStoreys,
	dockTopClearanceStoreys: values.dockTopClearanceStoreys,
	dockSpanColumns: values.dockSpanColumns,
	dockTurn: values.dockTurn
});
