import { defaults } from '../../config/town-parks';
import { measurePolygon, type Vec2 } from '../../lib/core/geometry';
import { Random } from '../../lib/core/random';
import type { Parcel } from '../../lib/domain/parcels';
import { projectGrove } from '../../lib/scene/surface';
import { buildAsset } from '../../lib/world/asset-registry';
import { readCityParkMask, minimumPlantingAreaM2 } from '../../lib/world/city-site';
import type { ParcelHouseResult } from '../../lib/world/city-growth';
import type { move } from '../../lib/core/object';
import type { createTownHouseStudy } from '../../lib/world/sandbox-world';

type Town = ReturnType<typeof createTownHouseStudy> & {
	local: (object: Parameters<typeof move>[0]) => ReturnType<typeof move>;
};
type Garden = Pick<Parcel, 'id' | 'outline' | 'blockId'> & {
	holes?: readonly (readonly Vec2[])[];
};
type ParkKind = 'parks' | 'shore' | 'gardens';
type Planting = Readonly<{ kind: ParkKind; garden: Garden }>;

/** Selects review greenery above the existing city plan. Only directly reserved holdings are
 * omitted from the house sheet; lanes, squares, topology and growth retain their addresses. */
export function createTownParks(town: Town, stockMask?: ReturnType<typeof readCityParkMask>) {
	const { holdings, blocks, layout, site } = town;
	const random = Random.create({ seed: layout.seed }).derive('town-parks');
	const study = new Set(Object.values(blocks).map(({ id }) => id));
	const rank = (id: string) => random.derive(id).number();
	const ordered = <T extends { id: string }>(items: readonly T[]) =>
		items
			.map((item) => ({ item, rank: rank(item.id) }))
			.sort((a, b) => a.rank - b.rank)
			.map(({ item }) => item);

	const mask = stockMask ?? readCityParkMask(holdings, site, layout.seed, study);
	const { parkParcels, shoreParcels } = mask;

	const open = holdings.blocks.flatMap(({ id: blockId, publicGround, plannedKind }) =>
		plannedKind === 'square'
			? []
			: [...publicGround.court, ...publicGround.open].flatMap(
					([outline, ...holes], i): Garden[] => {
						const area = [outline, ...holes].reduce(
							(total, ring) => total + measurePolygon(ring).area,
							0
						);
						return area >= minimumPlantingAreaM2
							? [{ id: JSON.stringify([blockId, 'open', i]), blockId, outline, holes }]
							: [];
					}
				)
	);

	const reservedPlantings: Planting[] = [
		...parkParcels.map((garden) => ({ kind: 'parks' as const, garden })),
		...shoreParcels.map((garden) => ({ kind: 'shore' as const, garden }))
	];

	return {
		parcelsByBlock: mask.parcelsByBlock,
		greenBlocks: mask.greenBlocks,
		reservedPlantings,
		/** Selects gardens from the open public ground and the unbuildable private parcels. */
		readGardens(
			unbuildable: readonly Extract<ParcelHouseResult, { status: 'unbuildable' }>[]
		): Planting[] {
			const gardens = [
				...open,
				...unbuildable
					.map(({ parcel }) => parcel)
					.filter(({ areaM2 }) => areaM2 >= minimumPlantingAreaM2)
			];
			const green = [
				...gardens.filter(({ blockId }) => study.has(blockId)),
				...ordered(gardens.filter(({ blockId }) => !study.has(blockId))).slice(
					0,
					defaults.openGardenLimit
				)
			];
			return green.map((garden) => ({ kind: 'gardens', garden }));
		},
		/** Draws the same grove as the brush on the selected holding. */
		draw(this: void, { kind, garden: { id, outline, holes } }: Planting) {
			const grove = buildAsset(
				'park/grove',
				{ kind: 'parcel', parcel: { id, outline }, holes, groundAt: town.groundAt },
				{},
				random.derive(id).seed
			);
			const triangles = grove.parts.reduce(
				(total, { shape }) =>
					total +
					(shape.kind === 'mesh'
						? shape.indices.length / /* Exact arithmetic: triangle arity. */ 3
						: 0),
				0
			);
			const drawables = projectGrove(town.local(grove)).map((part) => ({
				...part,
				id: JSON.stringify(['grove', id, part.id])
			}));
			return { kind, drawables, triangles };
		}
	};
}
