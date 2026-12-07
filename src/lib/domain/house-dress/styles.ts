import { defaults as dressDefaults } from '../../../config/house-dress';

/** House-engine mass profiles used by the dress style rows. */
export type DressFillKind = 'box' | 'round' | 'chamfer' | 'capsule' | 'pod';
/** Solid set on top of a run, inside the storey above it in the same cell. */
export type RoofKind = 'flat' | 'wedge' | 'cone' | 'dome';
/** Figure of an opening in a wall. */
export type OpeningKind = 'rect' | 'round' | 'triangle';

/** Dress choices shared by the body roles of a style. */
export type HouseDressDefaults = Readonly<{
	fill: Readonly<{
		kinds: readonly DressFillKind[];
		insetM: number;
		roundShareRatio: number;
	}>;
	roof: Readonly<{ kinds: readonly RoofKind[]; riseRatio: number }>;
	opening: Readonly<{
		kinds: readonly OpeningKind[];
		pitchM: number;
		sizeM: number;
		shareRatio: number;
		collar: boolean;
	}>;
	parts: Readonly<{ rims: boolean; accent: boolean; planters: boolean; treeShareRatio: number }>;
	slots: Readonly<{ body: readonly string[]; roof: readonly string[]; capsule: readonly string[] }>;
}>;

const absentPart = /* Exact arithmetic: absent planting has zero share. */ 0;
const solidFillZero = /* Exact arithmetic: a flush box needs no inset or corner radius. */ 0;
const flatRoofRise = /* Exact arithmetic: flat roofs have no rise. */ 0;
const solidFill = {
	insetM: solidFillZero,
	roundShareRatio: solidFillZero
};

function createStyle<const Defaults extends HouseDressDefaults>(dress: Defaults) {
	Object.freeze(dress.fill.kinds);
	Object.freeze(dress.roof.kinds);
	Object.freeze(dress.opening.kinds);
	Object.freeze(dress.slots.body);
	Object.freeze(dress.slots.roof);
	Object.freeze(dress.slots.capsule);
	for (const section of Object.values(dress)) Object.freeze(section);
	const shared = Object.freeze(dress);
	return Object.freeze({
		roles: Object.freeze({
			base: shared,
			core: shared,
			wing: shared,
			shaft: shared,
			crown: shared,
			annex: shared
		})
	});
}

/** Ordered house-engine style rows, each indexed by its body roles. */
export const houseDressStyles = Object.freeze({
	neutral: createStyle({
		fill: { ...solidFill, kinds: ['box'] },
		roof: { kinds: ['flat'], riseRatio: flatRoofRise },
		opening: {
			kinds: ['rect'],
			pitchM: dressDefaults.windowPitchM,
			sizeM: dressDefaults.windowWidthM,
			shareRatio: /* Exact arithmetic: every exposed neutral opening uses the same figure. */ 1,
			collar: false
		},
		parts: { rims: true, accent: true, planters: false, treeShareRatio: absentPart },
		slots: { body: ['wall'], roof: [], capsule: [] }
	}),
	memphis: createStyle({
		fill: {
			kinds: ['box', 'round', 'box', 'chamfer'],
			insetM: dressDefaults.memphisInsetM,
			roundShareRatio: dressDefaults.roundBlockShareRatio
		},
		roof: {
			kinds: ['flat', 'wedge', 'cone', 'dome', 'flat'],
			riseRatio: dressDefaults.memphisRoofRiseRatio
		},
		opening: {
			kinds: ['round', 'triangle'],
			pitchM: dressDefaults.memphisOpeningPitchM,
			sizeM: dressDefaults.memphisOpeningSizeM,
			shareRatio: dressDefaults.memphisOpeningShareRatio,
			collar: false
		},
		parts: { rims: true, accent: true, planters: false, treeShareRatio: absentPart },
		slots: {
			body: ['body-main', 'body-main', 'body-second', 'body-main'],
			roof: ['roof', 'body-second', 'roof'],
			capsule: []
		}
	}),
	archigram: createStyle({
		fill: {
			kinds: ['capsule'],
			insetM: dressDefaults.archigramCapsuleInsetM,
			roundShareRatio: dressDefaults.organicRoundShareRatio
		},
		roof: { kinds: ['flat'], riseRatio: flatRoofRise },
		opening: {
			kinds: ['round'],
			pitchM: dressDefaults.archigramOpeningPitchM,
			sizeM: dressDefaults.archigramOpeningSizeM,
			shareRatio: dressDefaults.archigramOpeningShareRatio,
			collar: false
		},
		parts: { rims: false, accent: false, planters: false, treeShareRatio: absentPart },
		slots: { body: [], roof: [], capsule: ['capsule', 'capsule', 'capsule-accent', 'capsule'] }
	}),
	organic: createStyle({
		fill: {
			kinds: ['pod'],
			insetM: dressDefaults.organicInsetM,
			roundShareRatio: dressDefaults.organicRoundShareRatio
		},
		roof: { kinds: ['dome'], riseRatio: dressDefaults.organicRoofRiseRatio },
		opening: {
			kinds: ['round'],
			pitchM: dressDefaults.organicOpeningPitchM,
			sizeM: dressDefaults.organicOpeningSizeM,
			shareRatio: dressDefaults.organicOpeningShareRatio,
			collar: false
		},
		parts: {
			rims: false,
			accent: true,
			planters: true,
			treeShareRatio: dressDefaults.organicTreeShareRatio
		},
		slots: { body: ['body-shell'], roof: ['body-shell'], capsule: [] }
	})
});

function readKeys<Row extends object>(row: Row): readonly (keyof Row)[] {
	return Object.freeze(Object.keys(row) as (keyof Row)[]);
}

/** Style IDs in row order. */
export const houseDressStyleIds = readKeys(houseDressStyles);

/** Body role names in row order. */
export const houseDressRoleNames = readKeys(houseDressStyles.neutral.roles);
