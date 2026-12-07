import { defaults as houseCourtDefaults } from '../../../config/house-court';
import { createCatalog } from '../../core/catalog';
import type { HouseOccupancyTendencies } from '../massing';
import {
	houseDressStyles,
	type RoofShape,
	type OpeningShape,
	type HouseDressDefaults
} from '../house-dress';
export type { RoofShape, OpeningShape };

/** A court run's fill, including its legacy merged envelope and inset block. */
export type FillKind = 'envelope' | 'block' | 'round' | 'chamfer' | 'pod' | 'capsule';

type FillArrangement = Readonly<{
	stackShareRatio: number;
	stackInsetM: number;
	capsuleShareRatio: number;
	capsuleGapM: number;
}>;

/** A style is a parameter set of the one house rule (FORM-10): occupancy tendencies, how a cell
 * is filled, roofs, openings, which part kinds appear, and the role slots its parts carry. Lists
 * are drawn from per cell with a keyed seed. `large` is the row's tendency for one building over a
 * large unit (hall, market, station shed, court block): its fill types and roof shapes and whether it
 * keeps a court. Any record of this shape is a valid style. */
export type HouseStyle = Pick<HouseDressDefaults, 'roof' | 'opening' | 'slots'> &
	Readonly<{
		id: string;
		occupancy: HouseOccupancyTendencies;
		fill: Omit<HouseDressDefaults['fill'], 'types'> &
			FillArrangement &
			Readonly<{ types: readonly FillKind[] }>;
		parts: Readonly<{
			rims: boolean;
			accent: boolean;
			galleries: boolean;
			stair: boolean;
			frame: boolean;
			braceShareRatio: number;
			tubeShareRatio: number;
			mastStoreys: number;
			planters: boolean;
			treeShareRatio: number;
		}>;
		large: Readonly<{
			fill: readonly FillKind[];
			roof: readonly RoofShape[];
			court: boolean;
		}>;
	}>;

const unsplitFill = /* Exact arithmetic: unsplit fills have no offsets or gaps. */ 0;
const unarrangedFill: FillArrangement = {
	stackShareRatio: unsplitFill,
	stackInsetM: unsplitFill,
	capsuleShareRatio: unsplitFill,
	capsuleGapM: unsplitFill
};

function createCourtFill(
	{ insetM, roundShareRatio }: HouseDressDefaults['fill'],
	types: readonly FillKind[],
	arrangement: Partial<FillArrangement> = {}
): HouseStyle['fill'] {
	return Object.freeze({
		insetM,
		roundShareRatio,
		...unarrangedFill,
		...arrangement,
		types: Object.freeze([...types])
	});
}

const disabledOccupancy = /* Exact arithmetic: zero disables an occupancy term. */ 0;
const absentPart = /* Exact arithmetic: absent parts have zero share and height. */ 0;
const frameDefaults = {
	braceShareRatio: absentPart,
	tubeShareRatio: absentPart,
	mastStoreys: absentPart
};

function createCourtParts(
	{ treeShareRatio, rims, accent, planters }: HouseDressDefaults['parts'],
	overrides: Partial<HouseStyle['parts']> = {}
): HouseStyle['parts'] {
	return {
		...frameDefaults,
		treeShareRatio,
		rims,
		accent,
		galleries: false,
		stair: true,
		frame: false,
		planters,
		...overrides
	};
}

const {
	neutral: {
		roles: { core: neutral }
	},
	memphis: {
		roles: { core: memphis }
	},
	archigram: {
		roles: { core: archigram }
	},
	organic: {
		roles: { core: organic }
	}
} = houseDressStyles;
const neutralOccupancy = {
	rearDropRatio: houseCourtDefaults.rearDropRatio,
	courtStepComplexityRatio: houseCourtDefaults.courtStepComplexityRatio,
	courtStepStoreys: houseCourtDefaults.courtStepStoreys,
	jitterComplexityRatio: houseCourtDefaults.jitterComplexityRatio,
	jitterShareRatio: houseCourtDefaults.jitterShareRatio,
	jitterStoreys: /* Exact arithmetic: jitter changes by one story. */ 1,
	groundOpenRatio: /* Exact arithmetic: the neutral body starts at the ground story. */ 0
};

function createLargeCourtStyle<const Style extends HouseStyle['large']>(style: Style): Style {
	Object.freeze(style.fill);
	Object.freeze(style.roof);
	return style;
}

const styleRows = [
	{
		id: 'neutral',
		occupancy: neutralOccupancy,
		fill: createCourtFill(neutral.fill, ['envelope']),
		roof: neutral.roof,
		opening: neutral.opening,
		parts: createCourtParts(neutral.parts, { galleries: true }),
		slots: neutral.slots,
		large: createLargeCourtStyle({ fill: ['envelope'], roof: ['flat'], court: false })
	},
	{
		id: 'memphis',
		occupancy: {
			...neutralOccupancy,
			rearDropRatio: houseCourtDefaults.memphisRearDropRatio,
			courtStepStoreys: disabledOccupancy,
			jitterComplexityRatio: disabledOccupancy,
			jitterShareRatio: houseCourtDefaults.memphisJitterShareRatio,
			jitterStoreys: houseCourtDefaults.memphisJitterStoreys
		},
		fill: createCourtFill(
			memphis.fill,
			memphis.fill.types.map((kind) => (kind === 'box' ? 'block' : kind)),
			{
				stackShareRatio: houseCourtDefaults.memphisStackShareRatio,
				stackInsetM: houseCourtDefaults.memphisStackInsetM
			}
		),
		roof: memphis.roof,
		opening: memphis.opening,
		parts: createCourtParts(memphis.parts),
		slots: memphis.slots,
		large: createLargeCourtStyle({ fill: ['envelope'], roof: ['wedge'], court: false })
	},
	{
		id: 'archigram',
		occupancy: {
			...neutralOccupancy,
			rearDropRatio: disabledOccupancy,
			courtStepStoreys: disabledOccupancy,
			jitterComplexityRatio: disabledOccupancy,
			jitterShareRatio: houseCourtDefaults.archigramJitterShareRatio,
			groundOpenRatio: houseCourtDefaults.archigramGroundOpenRatio
		},
		fill: createCourtFill(archigram.fill, archigram.fill.types, {
			capsuleShareRatio: houseCourtDefaults.archigramCapsuleShareRatio,
			capsuleGapM: houseCourtDefaults.archigramCapsuleGapM
		}),
		roof: archigram.roof,
		opening: archigram.opening,
		parts: createCourtParts(archigram.parts, {
			galleries: true,
			frame: true,
			braceShareRatio: houseCourtDefaults.archigramBraceShareRatio,
			tubeShareRatio: houseCourtDefaults.archigramTubeShareRatio,
			mastStoreys: houseCourtDefaults.archigramMastStoreys
		}),
		slots: archigram.slots,
		large: createLargeCourtStyle({ fill: ['capsule'], roof: ['flat'], court: false })
	},
	{
		id: 'organic',
		occupancy: {
			...neutralOccupancy,
			rearDropRatio: houseCourtDefaults.organicRearDropRatio,
			courtStepComplexityRatio: /* Exact arithmetic: court stepping starts at zero complexity. */ 0,
			jitterShareRatio: houseCourtDefaults.organicJitterShareRatio
		},
		fill: createCourtFill(organic.fill, organic.fill.types),
		roof: organic.roof,
		opening: organic.opening,
		parts: createCourtParts(organic.parts),
		slots: organic.slots,
		large: createLargeCourtStyle({ fill: ['pod'], roof: ['dome'], court: true })
	}
] as const satisfies readonly HouseStyle[];

const styles = createCatalog({ rows: styleRows });

type RegisteredStyle = (typeof styles.rows)[number];

/** The style rows of the chapter. `neutral` is the calm model house: one merged envelope with a
 * parapet rim, few plain openings, galleries, a stair and an entrance canopy. Body slots name
 * roles, not colours: `body-main` is the dominant body, `body-second` the contrasting one
 * (MAT-10); the scene assigns their materials. */
export const houseStyles = Object.freeze(
	Object.fromEntries(styles.rows.map((style) => [style.id, style])) as {
		[Style in RegisteredStyle as Style['id']]: Style;
	}
);

/** Style names in menu order. */
export type HouseStyleName = keyof typeof houseStyles;
