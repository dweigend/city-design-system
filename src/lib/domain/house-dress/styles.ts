import { defaults as dressDefaults } from '../../../config/house-dress';

/** House-engine mass profiles used by the dress style rows. */
export type DressFillType = 'box' | 'round' | 'chamfer' | 'capsule' | 'pod';
/** Solid set on top of a run, inside the storey above it in the same cell. */
export type RoofShape = 'flat' | 'wedge' | 'cone' | 'dome';
/** Figure of an opening in a wall. */
export type OpeningShape = 'rect' | 'round' | 'triangle';

/** Dress choices shared by the body roles of a style. */
export type HouseDressDefaults = Readonly<{
	large: Readonly<{ fill: readonly DressFillType[]; roof: readonly RoofShape[] }>;
	fill: Readonly<{
		types: readonly DressFillType[];
		insetM: number;
		roundShareRatio: number;
	}>;
	roof: Readonly<{ shapes: readonly RoofShape[]; riseRatio: number }>;
	opening: Readonly<{
		shapes: readonly OpeningShape[];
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
	Object.freeze(dress.large.fill);
	Object.freeze(dress.large.roof);
	Object.freeze(dress.fill.types);
	Object.freeze(dress.roof.shapes);
	Object.freeze(dress.opening.shapes);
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
		large: { fill: ['box'], roof: ['flat'] },
		fill: { ...solidFill, types: ['box'] },
		roof: { shapes: ['flat'], riseRatio: flatRoofRise },
		opening: {
			shapes: ['rect'],
			pitchM: dressDefaults.windowPitchM,
			sizeM: dressDefaults.windowWidthM,
			shareRatio: /* Exact arithmetic: every exposed neutral opening uses the same figure. */ 1,
			collar: false
		},
		parts: { rims: true, accent: true, planters: false, treeShareRatio: absentPart },
		slots: { body: ['wall'], roof: [], capsule: [] }
	}),
	memphis: createStyle({
		large: { fill: ['box'], roof: ['wedge'] },
		fill: {
			types: ['box', 'round', 'box', 'chamfer'],
			insetM: dressDefaults.memphisInsetM,
			roundShareRatio: dressDefaults.roundBlockShareRatio
		},
		roof: {
			shapes: ['flat', 'wedge', 'cone', 'dome', 'flat'],
			riseRatio: dressDefaults.memphisRoofRiseRatio
		},
		opening: {
			shapes: ['round', 'triangle'],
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
		large: { fill: ['capsule'], roof: ['flat'] },
		fill: {
			types: ['capsule'],
			insetM: dressDefaults.archigramCapsuleInsetM,
			roundShareRatio: dressDefaults.organicRoundShareRatio
		},
		roof: { shapes: ['flat'], riseRatio: flatRoofRise },
		opening: {
			shapes: ['round'],
			pitchM: dressDefaults.archigramOpeningPitchM,
			sizeM: dressDefaults.archigramOpeningSizeM,
			shareRatio: dressDefaults.archigramOpeningShareRatio,
			collar: false
		},
		parts: { rims: false, accent: false, planters: false, treeShareRatio: absentPart },
		slots: { body: [], roof: [], capsule: ['capsule', 'capsule', 'capsule-accent', 'capsule'] }
	}),
	organic: createStyle({
		large: { fill: ['pod'], roof: ['dome'] },
		fill: {
			types: ['pod'],
			insetM: dressDefaults.organicInsetM,
			roundShareRatio: dressDefaults.organicRoundShareRatio
		},
		roof: { shapes: ['dome'], riseRatio: dressDefaults.organicRoofRiseRatio },
		opening: {
			shapes: ['round'],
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
