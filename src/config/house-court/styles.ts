import { defineSettings } from '../setting';

type Unit = 'm' | 'ratio' | 'storeys';
const s = (value: number, unit: Unit, meaning: string, principle: string) => ({
	value,
	unit,
	meaning,
	principle,
	bounds: { min: 0 }
});

/** Memphis row: bold primitive solids stacked and offset, flat colour blocks, figures as openings. */
export const memphis = defineSettings({
	memphisRearDropRatio: s(
		0.2,
		'ratio',
		'Rear height loss of the Memphis row at complexity 1',
		'FORM-2'
	),
	memphisJitterShareRatio: s(0.95, 'ratio', 'Share of Memphis cells that rise or fall', 'FORM-2'),
	memphisJitterStoreys: s(2, 'storeys', 'Largest rise or fall of one Memphis cell', 'FORM-2')
});

/** Archigram row: a grey hairline frame on the cell edges carrying plug-in capsules and services. */
export const archigram = defineSettings({
	archigramJitterShareRatio: s(
		0.35,
		'ratio',
		'Share of Archigram frame columns that rise or fall',
		'FORM-3'
	),
	archigramGroundOpenRatio: s(
		1,
		'ratio',
		'Share of Archigram cells standing on an open ground storey',
		'FORM-3'
	),
	archigramBarM: s(0.16, 'm', 'Side of a frame bar section', 'FORM-6'),
	archigramBraceShareRatio: s(
		0.55,
		'ratio',
		'Share of exposed frame bays with a diagonal at complexity 1',
		'FORM-6'
	),
	archigramTubeShareRatio: s(
		0.35,
		'ratio',
		'Share of outer frame corners with a service tube at complexity 1',
		'COLOR-4'
	),
	archigramTubeRadiusM: s(0.32, 'm', 'Radius of a service tube', 'COLOR-4'),
	archigramMastStoreys: s(
		2,
		'storeys',
		'Height of the mast above the tallest frame column',
		'FORM-3'
	)
});

/** Organic row: rounded cell pods stepping down to the court in planted terraces. */
export const organic = defineSettings({
	organicRearDropRatio: s(
		1,
		'ratio',
		'Rear height loss of the organic row at complexity 1',
		'FORM-1'
	),
	organicJitterShareRatio: s(0.3, 'ratio', 'Share of organic cells that rise or fall', 'FORM-1')
});

/** Shared frame settings. */
export const shapes = defineSettings({
	frameDeckThicknessM: s(0.2, 'm', 'Thickness of a frame deck', 'FORM-6'),
	mastBarM: s(0.12, 'm', 'Side of a mast bar', 'FORM-6'),
	tubeCornerInsetRatio: s(
		1 / 8,
		'ratio',
		'Share of the service tube radius left out of the corner rounding',
		'FORM-6'
	),
	tubeRoofRiseStoreyDivisor: s(
		2,
		'ratio',
		'Divisor of one storey height for service tube extension above the roof',
		'FORM-6'
	),
	mastArmReachRatio: s(
		1 / 4,
		'ratio',
		'Mast arm reach from the pole as a share of the cell edge',
		'FORM-6'
	),
	mastUpperBarOffsetRatio: s(
		4,
		'ratio',
		'Upper crossbar distance below the mast top in bar widths',
		'FORM-6'
	),
	mastLowerBarOffsetRatio: s(
		8,
		'ratio',
		'Lower crossbar distance below the mast top in bar widths',
		'FORM-6'
	),
	mastPoleGaugeRatio: s(2, 'ratio', 'Pole width in crossbar widths', 'FORM-6')
});
