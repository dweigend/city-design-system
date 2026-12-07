import type { Vec2 } from '../../core/geometry';
import { Random } from '../../core/random';
import { defaults } from '../../../config/house-site';
import {
	createHouseCourt,
	createHouseObject,
	houseStyles,
	houseScale,
	type AdjoiningWall,
	type HouseDetail,
	type HouseStyle
} from '../../domain/house-court';
import type { HouseInputs, HouseSite, HouseScale } from '../../domain/massing';
import type { ParcelBlock } from '../../domain/parcels';
import {
	readParcelContactEdges,
	readParcelSpace,
	type ParcelSpaceRecipe,
	type ParcelSpaceSite
} from '../city-site';

const { cornerSineRatio } = defaults;

/** Selects vertical sizing, plan subdivision and storey programs for a parcel house. */
export type ParcelHouseRecipe = ParcelSpaceRecipe &
	Readonly<{
		/** Stable revision for custom program or subdivision code used by a sandbox world. */
		key?: string;
		/** Selects occupied uses and phases using the parcel's common bay as a program anchor. */
		storeyProgram?: (
			parcelId: string,
			baseDatumIndex: number
		) => NonNullable<HouseSite['storeyProgram']>;
	}>;

/** A parcel and its permanent frontage, with the active columns and common city datum.
 * `groundAt` reads the ground elevation in meters at a plan point. Without it the lane is taken
 * at the house's base and the entrance needs no steps. */
export type ParcelHouseSite = ParcelSpaceSite &
	Readonly<{
		linearToleranceM: number;
		scale?: HouseScale | 'by-area';
		recipe?: ParcelHouseRecipe;
	}>;

function direction(ring: readonly Vec2[], i: number): Vec2 {
	const [[x, y], [u, v]] = [ring[i], ring[(i + 1) % ring.length]];
	const length = Math.hypot(u - x, v - y);
	return [(u - x) / length, (v - y) / length];
}

/** True when another lane edge of the parcel turns away from the frontage: a block corner. */
function isCorner(ring: readonly Vec2[], frontage: number, block: ParcelBlock): boolean {
	const [fx, fy] = direction(ring, frontage);
	return readParcelContactEdges(ring, block.netGround).some((i) => {
		const [dx, dy] = direction(ring, i);
		return i !== frontage && Math.abs(fx * dy - fy * dx) > cornerSineRatio;
	});
}

/** Places one seeded house in an addressed private parcel. The portal identifies its CCW
 * frontage edge and the block's court tags identify the sides that open onto a shared court.
 * The highest common base and lowest roof of the member bays define the vertical range.
 * When given, `groundAt` samples the parcel footprint for the plinth and the chosen entrance
 * midpoint for access. `scale` defaults to regular. The town requests area-based scale.
 * A parcel that cannot take a house returns `unbuildable` with its reason, leaving the ground
 * available as garden. Throws for a public holding, mismatched frontage or missing members. */
export function createParcelHouse(
	site: ParcelHouseSite,
	inputs: HouseInputs,
	style: HouseStyle = houseStyles.neutral
) {
	const { parcel, portal, block, groundAt, scale, recipe } = site;
	const prepared = readParcelSpace(site);
	if (prepared.reason)
		return Object.freeze({
			status: 'unbuildable',
			reason: prepared.reason,
			parcel,
			portal
		} as const);
	const { space, baseLevel, ring, edge, terrain, datumIndex } = prepared;
	const house = createHouseCourt(
		space,
		{ ...inputs, seed: Random.create({ seed: inputs.seed }).derive(parcel.id).seed },
		style,
		{
			groundAtEntrance: groundAt,
			corner: isCorner(ring, edge, block),
			groundZ: terrain.low,
			scale: scale === 'by-area' ? houseScale(space) : scale,
			fillProfile: recipe?.fillProfile,
			storeyProgram: recipe?.storeyProgram?.(parcel.id, datumIndex)
		}
	);
	if (house.unbuildable)
		return Object.freeze({
			status: 'unbuildable',
			reason: house.unbuildable,
			parcel,
			portal
		} as const);
	return Object.freeze({
		status: 'placed',
		parcel,
		portal,
		style,
		space,
		house,
		baseLevel,
		groundZ: house.site.groundZ ?? terrain.low,
		laneZ: house.site.laneZ ?? space.baseZ
	} as const);
}

/** A city parcel's occupied house or named reason why it remains garden. */
export type ParcelHouseResult = ReturnType<typeof createParcelHouse>;

/** A private parcel house that fitted its frontage, ground and bay. */
export type PlacedParcelHouse = Extract<ParcelHouseResult, { status: 'placed' }>;

/** Builds a placed house. Its ground plates reach down to the lowest sampled ground under the parcel as a
 * plinth, and the entrance steps stand on that ground. Adjoining walls suppress openings. */
export function createParcelHouseObject(
	{ style, space, house }: PlacedParcelHouse,
	detail: HouseDetail,
	adjoiningWalls: readonly AdjoiningWall[] = []
) {
	return createHouseObject(space, house, detail, style, adjoiningWalls);
}
