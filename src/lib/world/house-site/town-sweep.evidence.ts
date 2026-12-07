import { strict as assert } from 'node:assert';
import { defaults } from '../../../config/house-site';
import { measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { houseFigures, type HouseStyle } from '../../domain/house-court';
import type { AddressedParcel, ParcelBlock } from '../../domain/parcels';
import {
	createParcelHouse,
	createParcelHouseObject,
	createTownHouseStudy,
	type PlacedParcelHouse
} from './index';

const townHouseInputs = { height: 14, width: 28, complexity: 0.6, seed: 3 };

export function placeTownParcel(
	{ portals, columns, layout, holdings, groundAt }: ReturnType<typeof createTownHouseStudy>,
	parcel: AddressedParcel,
	block: ParcelBlock,
	style?: HouseStyle
) {
	return createParcelHouse(
		{
			parcel,
			portal: required(portals.get(parcel.portalId), 'parcel portal'),
			block,
			columns,
			datumZ: layout.datumZ,
			linearToleranceM: holdings.linearToleranceM,
			groundAt,
			scale: 'by-area'
		},
		townHouseInputs,
		style
	);
}

function groundProbes(polygon: readonly Vec2[]): Vec2[] {
	const mids = polygon.map(([x, y], i): Vec2 => {
		const [u, v] = polygon[(i + 1) % polygon.length];
		return [(x + u) / 2, (y + v) / 2];
	});
	return [...polygon, ...mids, required(measurePolygon(polygon).centroid, 'plate centroid')];
}

export function readPlacementFailures(
	id: string,
	placed: PlacedParcelHouse,
	groundAt: (point: Vec2) => number
) {
	const failures: string[] = [];
	const { space, house } = placed;
	const figures = houseFigures(space, house);
	if (!figures.builtCells) failures.push(`empty ${id}`);
	if (figures.storeys > space.storeyCount) failures.push(`over cap ${id}`);
	const object = createParcelHouseObject(placed, 'block');
	const entrance = object.anchors.find(({ name }) => name === 'entrance')?.position;
	if (!entrance) failures.push(`missing entrance ${id}`);
	else {
		const [x, y, z] = entrance;
		if (Math.abs(z - groundAt([x, y])) > defaults.groundToleranceM + Number.EPSILON)
			failures.push(`entrance height ${id}`);
	}
	const floating = object.parts.some(
		({ shape, slot }) =>
			(slot === 'plot' || slot === 'court') &&
			shape.kind === 'prism' &&
			groundProbes(shape.polygon).some(
				(point) => shape.base > groundAt(point) + defaults.groundToleranceM
			)
	);
	if (floating) failures.push(`floating plate ${id}`);
	return failures;
}

// Run explicitly with heavy-slot -- bun src/lib/world/house-site/town-sweep.evidence.ts.
if (import.meta.main) {
	for (const relief of [0, 0.5, 1]) {
		const town = createTownHouseStudy({ relief });
		const { blocks, holdings, groundAt } = town;
		assert(blocks.block.laneIds.some((id) => blocks.neighbour.laneIds.includes(id)));
		const byId = new Map(holdings.blocks.map((block) => [block.id, block]));
		const counts = { parcels: 0, placed: 0, unbuildable: 0 };
		const reasons = new Map<string, number>();
		const failures: string[] = [];
		for (const parcel of holdings.parcels) {
			if (parcel.publicUse) continue;
			counts.parcels += 1;
			const placed = placeTownParcel(
				town,
				parcel,
				required(byId.get(parcel.blockId), 'parcel block')
			);
			if (placed.status === 'unbuildable') {
				counts.unbuildable += 1;
				reasons.set(placed.reason, (reasons.get(placed.reason) ?? 0) + 1);
				continue;
			}
			counts.placed += 1;
			failures.push(...readPlacementFailures(parcel.id, placed, groundAt));
		}
		console.log('Town parcel sweep', { relief, ...counts, reasons: Object.fromEntries(reasons) });
		assert.equal(counts.placed + counts.unbuildable, counts.parcels);
		assert(counts.placed > 2000);
		assert.deepEqual(failures, []);
	}
}
