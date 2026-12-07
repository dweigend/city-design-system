import { defineSettings } from '../setting';

type Unit = 'm' | 'ratio' | 'storeys';
const styleSetting = (value: number, unit: Unit, meaning: string, principle: string) => ({
	value,
	unit,
	meaning,
	principle,
	bounds: { min: 0 }
});

/** Memphis row: bold primitive solids stacked and offset, flat colour blocks, figures as openings. */
export const memphis = defineSettings({
	memphisStackShareRatio: styleSetting(
		0.7,
		'ratio',
		'Share of Memphis runs split into two stacked, offset solids',
		'FORM-2'
	),
	memphisStackInsetM: styleSetting(
		1.4,
		'm',
		'Extra inset of the upper solid of a split Memphis run',
		'FORM-2'
	),
	memphisRearDropRatio: styleSetting(
		0.2,
		'ratio',
		'Rear height loss of the Memphis row at complexity 1',
		'FORM-2'
	),
	memphisJitterShareRatio: styleSetting(
		0.95,
		'ratio',
		'Share of Memphis cells that rise or fall',
		'FORM-2'
	),
	memphisJitterStoreys: styleSetting(
		2,
		'storeys',
		'Largest rise or fall of one Memphis cell',
		'FORM-2'
	)
});

/** Archigram row: a grey hairline frame on the cell edges carrying plug-in capsules and services. */
export const archigram = defineSettings({
	archigramCapsuleShareRatio: styleSetting(
		0.62,
		'ratio',
		'Share of framed Archigram cell storeys holding a capsule',
		'FORM-3'
	),
	archigramCapsuleGapM: styleSetting(
		0.45,
		'm',
		'Vertical clearance of a capsule within its storey',
		'FORM-3'
	),
	archigramJitterShareRatio: styleSetting(
		0.35,
		'ratio',
		'Share of Archigram frame columns that rise or fall',
		'FORM-3'
	),
	archigramGroundOpenRatio: styleSetting(
		1,
		'ratio',
		'Share of Archigram cells standing on an open ground storey',
		'FORM-3'
	),
	archigramBarM: styleSetting(0.16, 'm', 'Side of a frame bar section', 'FORM-6'),
	archigramBraceShareRatio: styleSetting(
		0.55,
		'ratio',
		'Share of exposed frame bays with a diagonal at complexity 1',
		'FORM-6'
	),
	archigramTubeShareRatio: styleSetting(
		0.35,
		'ratio',
		'Share of outer frame corners with a service tube at complexity 1',
		'COLOR-4'
	),
	archigramTubeRadiusM: styleSetting(0.32, 'm', 'Radius of a service tube', 'COLOR-4'),
	archigramMastStoreys: styleSetting(
		2,
		'storeys',
		'Height of the mast above the tallest frame column',
		'FORM-3'
	)
});

/** Organic row: rounded cell pods stepping down to the court in planted terraces. */
export const organic = defineSettings({
	organicRearDropRatio: styleSetting(
		1,
		'ratio',
		'Rear height loss of the organic row at complexity 1',
		'FORM-1'
	),
	organicJitterShareRatio: styleSetting(
		0.3,
		'ratio',
		'Share of organic cells that rise or fall',
		'FORM-1'
	)
});

/** Shared frame settings. */
export const shapes = defineSettings({
	frameDeckThicknessM: styleSetting(0.2, 'm', 'Thickness of a frame deck', 'FORM-6'),
	mastBarM: styleSetting(0.12, 'm', 'Side of a mast bar', 'FORM-6'),
	tubeCornerInsetRatio: styleSetting(
		1 / 8,
		'ratio',
		'Share of the service tube radius left out of the corner rounding',
		'FORM-6'
	),
	tubeRoofRiseStoreyDivisor: styleSetting(
		2,
		'ratio',
		'Divisor of one storey height for service tube extension above the roof',
		'FORM-6'
	),
	mastArmReachRatio: styleSetting(
		1 / 4,
		'ratio',
		'Mast arm reach from the pole as a share of the cell edge',
		'FORM-6'
	),
	mastUpperBarOffsetRatio: styleSetting(
		4,
		'ratio',
		'Upper crossbar distance below the mast top in bar widths',
		'FORM-6'
	),
	mastLowerBarOffsetRatio: styleSetting(
		8,
		'ratio',
		'Lower crossbar distance below the mast top in bar widths',
		'FORM-6'
	),
	mastPoleGaugeRatio: styleSetting(2, 'ratio', 'Pole width in crossbar widths', 'FORM-6')
});
