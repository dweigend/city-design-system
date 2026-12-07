import { defaults as d } from '../../../config/house-court';
import { createCatalog } from '../../core/catalog';
import type { HouseOccupancyTendencies } from '../massing';
import {
	houseDressStyles,
	type DressFillKind,
	type RoofKind,
	type OpeningKind,
	type HouseDressDefaults
} from '../house-dress';
export type { RoofKind, OpeningKind };

/** Legacy fill choice of `house-court`; maps `house-dress`'s `'merged'` back to `'envelope'`. */
export type FillKind = 'envelope' | Exclude<DressFillKind, 'merged'>;

function toLegacyFillKinds(kinds: readonly DressFillKind[]): readonly FillKind[] {
	return Object.freeze(kinds.map((kind) => (kind === 'merged' ? 'envelope' : kind)));
}

function toLegacyFill(
	fill: HouseDressDefaults['fill']
): Omit<HouseDressDefaults['fill'], 'kinds'> & Readonly<{ kinds: readonly FillKind[] }> {
	return Object.freeze({ ...fill, kinds: toLegacyFillKinds(fill.kinds) });
}

/** A style is a parameter set of the one house rule (FORM-10): occupancy tendencies, how a cell
 * is filled, roofs, openings, which part kinds appear, and the role slots its parts carry. Lists
 * are drawn from per cell with a keyed seed. `large` is the row's tendency for one building over a
 * large unit (hall, market, station shed, court block): its fill and roof kinds and whether it
 * keeps a court. Any record of this shape is a valid style. */
export type HouseStyle = Pick<HouseDressDefaults, 'roof' | 'opening' | 'slots'> &
	Readonly<{
		id: string;
		occupancy: HouseOccupancyTendencies;
		fill: Omit<HouseDressDefaults['fill'], 'kinds'> & Readonly<{ kinds: readonly FillKind[] }>;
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
			roof: readonly RoofKind[];
			court: boolean;
		}>;
	}>;

const disabledOccupancy = /* Exact arithmetic: zero disables an occupancy term. */ 0;
const absentPart = /* Exact arithmetic: absent parts have zero share and height. */ 0;
const none = { braceShareRatio: absentPart, tubeShareRatio: absentPart, mastStoreys: absentPart };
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
	rearDropRatio: d.rearDropRatio,
	courtStepComplexityRatio: d.courtStepComplexityRatio,
	courtStepStoreys: d.courtStepStoreys,
	jitterComplexityRatio: d.jitterComplexityRatio,
	jitterShareRatio: d.jitterShareRatio,
	jitterStoreys: /* Exact arithmetic: jitter changes by one story. */ 1,
	groundOpenRatio: /* Exact arithmetic: the neutral body starts at the ground story. */ 0
};

const styleRows = [
	{
		id: 'neutral',
		occupancy: neutralOccupancy,
		fill: toLegacyFill(neutral.fill),
		roof: neutral.roof,
		opening: neutral.opening,
		parts: {
			...none,
			treeShareRatio: neutral.parts.treeShareRatio,
			rims: neutral.parts.rims,
			accent: neutral.parts.accent,
			galleries: true,
			stair: true,
			frame: false,
			planters: neutral.parts.planters
		},
		slots: neutral.slots,
		large: { fill: toLegacyFillKinds(neutral.large.fill), roof: neutral.large.roof, court: false }
	},
	{
		id: 'memphis',
		occupancy: {
			...neutralOccupancy,
			rearDropRatio: d.memphisRearDropRatio,
			courtStepStoreys: disabledOccupancy,
			jitterComplexityRatio: disabledOccupancy,
			jitterShareRatio: d.memphisJitterShareRatio,
			jitterStoreys: d.memphisJitterStoreys
		},
		fill: toLegacyFill(memphis.fill),
		roof: memphis.roof,
		opening: memphis.opening,
		parts: {
			...none,
			treeShareRatio: memphis.parts.treeShareRatio,
			rims: memphis.parts.rims,
			accent: memphis.parts.accent,
			galleries: false,
			stair: true,
			frame: false,
			planters: memphis.parts.planters
		},
		slots: memphis.slots,
		large: { fill: toLegacyFillKinds(memphis.large.fill), roof: memphis.large.roof, court: false }
	},
	{
		id: 'archigram',
		occupancy: {
			...neutralOccupancy,
			rearDropRatio: disabledOccupancy,
			courtStepStoreys: disabledOccupancy,
			jitterComplexityRatio: disabledOccupancy,
			jitterShareRatio: d.archigramJitterShareRatio,
			groundOpenRatio: d.archigramGroundOpenRatio
		},
		fill: toLegacyFill(archigram.fill),
		roof: archigram.roof,
		opening: archigram.opening,
		parts: {
			...none,
			treeShareRatio: archigram.parts.treeShareRatio,
			rims: archigram.parts.rims,
			accent: archigram.parts.accent,
			galleries: true,
			stair: true,
			frame: true,
			planters: archigram.parts.planters,
			braceShareRatio: d.archigramBraceShareRatio,
			tubeShareRatio: d.archigramTubeShareRatio,
			mastStoreys: d.archigramMastStoreys
		},
		slots: archigram.slots,
		large: {
			fill: toLegacyFillKinds(archigram.large.fill),
			roof: archigram.large.roof,
			court: false
		}
	},
	{
		id: 'organic',
		occupancy: {
			...neutralOccupancy,
			rearDropRatio: d.organicRearDropRatio,
			courtStepComplexityRatio: /* Exact arithmetic: court stepping starts at zero complexity. */ 0,
			jitterShareRatio: d.organicJitterShareRatio
		},
		fill: toLegacyFill(organic.fill),
		roof: organic.roof,
		opening: organic.opening,
		parts: {
			...none,
			treeShareRatio: organic.parts.treeShareRatio,
			rims: organic.parts.rims,
			accent: organic.parts.accent,
			galleries: false,
			stair: true,
			frame: false,
			planters: organic.parts.planters
		},
		slots: organic.slots,
		large: { fill: toLegacyFillKinds(organic.large.fill), roof: organic.large.roof, court: true }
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
