import { type Vec2 } from '../../core/geometry';
import type { CityColumn } from '../../domain/city-volume';
import {
	createMovementNetwork,
	type MovementLink,
	type MovementNode
} from '../../domain/movement-network';
import type { CityMovementKind } from '../city-movement';
import { createParcelHouse, type ParcelHouseSite } from '../house-site';
import { createVerticalCity } from './index';

export function placedHouse(id: string, x: number, seed: number, baseZ: number) {
	const outline: readonly Vec2[] = [
		[x, 0],
		[x + 20, 0],
		[x + 20, 20],
		[x, 20]
	];
	const corners = outline.map((position, i) => ({ id: String(i), position }));
	const portalId = id + '/portal';
	const blockId = id + '/block';
	const column: CityColumn = {
		planCellId: id,
		corners: corners.map(({ id, position }) => ({ id, position: [...position, baseZ] })),
		neighbors: [null, null, null, null],
		levels: 2,
		districtId: 'fixture',
		densityRegionId: 'fixture',
		kind: 'block',
		planScope: 'flat'
	};
	const site: ParcelHouseSite = {
		parcel: {
			id,
			blockId,
			splitPath: [],
			plannedKind: 'stock',
			publicUse: false,
			outline,
			corners,
			areaM2: 400,
			portalId
		},
		block: {
			id: blockId,
			memberCellIds: [id],
			plannedKind: 'stock',
			nodeIds: corners.map(({ id }) => id),
			outline,
			laneIds: ['lane'],
			grossAreaM2: 400,
			laneAreaM2: 0,
			laneGround: [],
			netGround: [[outline]],
			parcelableGround: [[outline]],
			courtFit: 'not-planned',
			publicGround: { court: [], passage: [], open: [] },
			accounting: { parcelAreaM2: 400, passageAreaM2: 0, courtAreaM2: 0, openAreaM2: 0 }
		},
		portal: {
			id: portalId,
			parcelId: id,
			side: ['0', '1'],
			laneId: 'lane',
			points: [outline[0], outline[1]],
			frontageM: 20
		},
		columns: new Map([[id, column]]),
		datumZ: baseZ,
		linearToleranceM: 0,
		groundAt: () => 0,
		recipe: { fillProfile: true, subgridId: 'corner-quad', subgridOptions: { refinementRounds: 0 } }
	};
	const result = createParcelHouse(site, { seed, height: 7, width: 28, complexity: 0 });
	if (result.status !== 'placed') throw new Error(result.reason);
	return result;
}

export function fixtureGround(buildings: readonly ReturnType<typeof placedHouse>[]) {
	const nodes: MovementNode[] = buildings.flatMap(({ portal }) => {
		const [x] = portal.points[0];
		return [
			{ id: portal.id, position: [x + 10, -1, 0], level: 'ground' },
			{ id: 'lane/' + portal.parcelId, position: [x + 10, -3, 0], level: 'ground' }
		];
	});
	const links: MovementLink<CityMovementKind>[] = buildings.map(({ portal }) => ({
		id: 'tap/' + portal.id,
		kind: 'lane',
		nodeIds: ['lane/' + portal.parcelId, portal.id],
		cost: 2
	}));
	return {
		network: createMovementNetwork(nodes, links),
		portalNodeIds: new Map(buildings.map(({ portal }) => [portal.id, portal.id]))
	};
}

export const fixtureApproach: Parameters<typeof createVerticalCity>[4] = (from, to) => ({
	via: [[to.origin[0], from[1], from[2]]]
});

/** Two occupied buildings share a lane and face each other across an eight-meter gap. */
export function verticalExample(baseZ = 0) {
	const buildings = [placedHouse('west', 0, 3, baseZ), placedHouse('east', 28, 4, baseZ)];
	const read = (next = buildings) =>
		createVerticalCity('flat', next, fixtureGround(next), () => 0, fixtureApproach);
	return {
		buildings,
		read,
		city: read(),
		start: 'lane/west',
		end: 'lane/east'
	};
}
