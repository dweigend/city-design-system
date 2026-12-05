import { defineSettings, settingValues } from '../../../src/config/setting';

export const settings = defineSettings({
	contactSheetColumns: {
		value: 3,
		unit: 'count',
		meaning: 'Maximum panels across the sheet',
		rationale: 'Keeps three adjacent seeds visible at a typical desktop width.'
	},
	contactSheetPanelWidthPx: {
		value: 360,
		unit: 'px',
		meaning: 'Width of a variant panel',
		rationale: 'Fits a parameter label and seed above the projection.'
	},
	contactSheetPanelHeightPx: {
		value: 260,
		unit: 'px',
		meaning: 'Height of a variant panel',
		rationale: 'Leaves space for an orthographic view beneath two label lines.'
	},
	contactSheetPaddingPx: {
		value: 16,
		unit: 'px',
		meaning: 'Inset from the panel edges',
		rationale: 'Keeps labels and the common-scale geometry clear of cell borders.'
	},
	contactSheetHeaderHeightPx: {
		value: 64,
		unit: 'px',
		meaning: 'Space above the projection reserved for labels',
		rationale: 'Holds the seed, parameter name and outcome.'
	},
	contactSheetLineHeightPx: {
		value: 16,
		unit: 'px',
		meaning: 'Text size and spacing for panel labels',
		rationale: 'Keeps the report legible at its native size.'
	},
	contactSheetYawRad: {
		value: -Math.PI / 4,
		unit: 'rad',
		meaning: 'Orthographic bearing around the world vertical',
		rationale: 'Shows two sides of an axis-aligned specimen.'
	},
	contactSheetElevationRad: {
		value: Math.PI / 6,
		unit: 'rad',
		meaning: 'Orthographic angle above the horizontal',
		rationale: 'Shows roof features while keeping the elevations readable.'
	}
});

export const sheet = settingValues(settings);
