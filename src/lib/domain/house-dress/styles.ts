import { defaults as d } from '../../../config/house-dress';

/** How a body volume is filled: merged flush mass, an inset block, a round or chamfered primitive,
 * a soft pod, or framed stories holding capsules. */
export type DressFillKind = 'merged' | 'block' | 'round' | 'chamfer' | 'pod' | 'capsule';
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
		stackShareRatio: number;
		stackInsetM: number;
		capsuleShareRatio: number;
		capsuleGapM: number;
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
	large: Readonly<{ fill: readonly DressFillKind[]; roof: readonly RoofKind[] }>;
}>;

const absentPart = /* Exact arithmetic: absent planting has zero share. */ 0;
const solidFillZero = /* Exact arithmetic: solid fill leaves no gap, inset or partial fill. */ 0;
const flatRoofRise = /* Exact arithmetic: flat roofs have no rise. */ 0;
const solidFill = {
	insetM: solidFillZero,
	roundShareRatio: solidFillZero,
	stackShareRatio: solidFillZero,
	stackInsetM: solidFillZero,
	capsuleShareRatio: solidFillZero,
	capsuleGapM: solidFillZero
};

function createStyle<const Defaults extends HouseDressDefaults>(dress: Defaults) {
	Object.freeze(dress.fill.kinds);
	Object.freeze(dress.roof.kinds);
	Object.freeze(dress.opening.kinds);
	Object.freeze(dress.slots.body);
	Object.freeze(dress.slots.roof);
	Object.freeze(dress.slots.capsule);
	Object.freeze(dress.large.fill);
	Object.freeze(dress.large.roof);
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
		fill: { ...solidFill, kinds: ['merged'] },
		roof: { kinds: ['flat'], riseRatio: flatRoofRise },
		opening: {
			kinds: ['rect'],
			pitchM: d.windowPitchM,
			sizeM: d.windowWidthM,
			shareRatio: /* Exact arithmetic: every exposed neutral opening uses the same figure. */ 1,
			collar: false
		},
		parts: { rims: true, accent: true, planters: false, treeShareRatio: absentPart },
		slots: { body: ['wall'], roof: [], capsule: [] },
		large: { fill: ['merged'], roof: ['flat'] }
	}),
	memphis: createStyle({
		fill: {
			...solidFill,
			kinds: ['block', 'round', 'block', 'chamfer'],
			insetM: d.memphisInsetM,
			roundShareRatio: d.roundBlockShareRatio,
			stackShareRatio: d.memphisStackShareRatio,
			stackInsetM: d.memphisStackInsetM
		},
		roof: { kinds: ['flat', 'wedge', 'cone', 'dome', 'flat'], riseRatio: d.memphisRoofRiseRatio },
		opening: {
			kinds: ['round', 'triangle'],
			pitchM: d.memphisOpeningPitchM,
			sizeM: d.memphisOpeningSizeM,
			shareRatio: d.memphisOpeningShareRatio,
			collar: false
		},
		parts: { rims: true, accent: true, planters: false, treeShareRatio: absentPart },
		slots: {
			body: ['body-main', 'body-main', 'body-second', 'body-main'],
			roof: ['roof', 'body-second', 'roof'],
			capsule: []
		},
		large: { fill: ['merged'], roof: ['wedge'] }
	}),
	archigram: createStyle({
		fill: {
			...solidFill,
			kinds: ['capsule'],
			insetM: d.archigramCapsuleInsetM,
			roundShareRatio: d.organicRoundShareRatio,
			capsuleShareRatio: d.archigramCapsuleShareRatio,
			capsuleGapM: d.archigramCapsuleGapM
		},
		roof: { kinds: ['flat'], riseRatio: flatRoofRise },
		opening: {
			kinds: ['round'],
			pitchM: d.archigramOpeningPitchM,
			sizeM: d.archigramOpeningSizeM,
			shareRatio: d.archigramOpeningShareRatio,
			collar: false
		},
		parts: { rims: false, accent: false, planters: false, treeShareRatio: absentPart },
		slots: { body: [], roof: [], capsule: ['capsule', 'capsule', 'capsule-accent', 'capsule'] },
		large: { fill: ['capsule'], roof: ['flat'] }
	}),
	organic: createStyle({
		fill: {
			...solidFill,
			kinds: ['pod'],
			insetM: d.organicInsetM,
			roundShareRatio: d.organicRoundShareRatio
		},
		roof: { kinds: ['dome'], riseRatio: d.organicRoofRiseRatio },
		opening: {
			kinds: ['round'],
			pitchM: d.organicOpeningPitchM,
			sizeM: d.organicOpeningSizeM,
			shareRatio: d.organicOpeningShareRatio,
			collar: false
		},
		parts: { rims: false, accent: true, planters: true, treeShareRatio: d.organicTreeShareRatio },
		slots: { body: ['body-shell'], roof: ['body-shell'], capsule: [] },
		large: { fill: ['pod'], roof: ['dome'] }
	})
});

function readKeys<Row extends object>(row: Row): readonly (keyof Row)[] {
	return Object.freeze(Object.keys(row) as (keyof Row)[]);
}

/** Style IDs in row order. */
export const houseDressStyleIds = readKeys(houseDressStyles);

/** Body role names in row order. */
export const houseDressRoleNames = readKeys(houseDressStyles.neutral.roles);
