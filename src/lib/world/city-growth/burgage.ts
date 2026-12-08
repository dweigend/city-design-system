import {
	distance,
	measurePolygon,
	measurePointSegmentDistance,
	readVertexMean,
	type Vec2
} from '../../core/geometry';
import { required } from '../../core/invariant';
import { DegenerateParcelError, fineCellWidth, type FineCell } from '../../domain/cell-space';
import { clipToOutline } from '../../domain/material';
import type { ParcelPortal } from '../../domain/parcels';
import type { ParcelSpaceSite } from '../city-site';
import { placeParcelStock, type PlacedParcelHouse } from './parcel-stock';
import type { CityConstructionEra, CityGrowthCourtAccess } from './types';

export type Burgage = Readonly<{
	placed: PlacedParcelHouse;
	frontId: string;
	rearId: string;
	courtAccess: CityGrowthCourtAccess;
	groundByCell: ReadonlyMap<string, Readonly<{ lowest: number; highest: number }>>;
}>;

function neighbors(cell: FineCell) {
	return cell.sides.flatMap(({ neighbour }) => (neighbour === null ? [] : [neighbour])).sort();
}

function readPaths(first: FineCell, cells: ReadonlyMap<string, FineCell>) {
	const paths = new Map([[first.id, [first]]]);
	for (const path of paths.values()) {
		for (const id of neighbors(required(path.at(-1), 'path end'))) {
			const cell = cells.get(id);
			if (cell && !paths.has(id)) paths.set(id, [...path, cell]);
		}
	}
	return paths;
}

function frontageDistance(cell: FineCell, point: Vec2) {
	return Math.min(
		...cell.sides.flatMap(({ frontage }, i) =>
			frontage
				? [measurePointSegmentDistance(point, cell.quad[i], cell.quad[(i + 1) % cell.quad.length])]
				: []
		)
	);
}

function readWingIds(
	path: readonly FineCell[],
	cells: ReadonlyMap<string, FineCell>,
	builtIds: ReadonlySet<string>,
	depthOf: (cell: FineCell) => number
) {
	const reserved = new Set(path.map(({ id }) => id));
	const frontIds = neighbors(path[0])
		.filter((id) => !reserved.has(id) && cells.get(id)?.sides.some(({ frontage }) => frontage))
		.sort((a, b) => Number(builtIds.has(b)) - Number(builtIds.has(a)) || (a < b ? -1 : 1));
	const access = new Set(path.slice(1).flatMap(neighbors));
	for (const frontId of frontIds) {
		const front = required(cells.get(frontId), 'front wing');
		const rearId = neighbors(front).find((id) => {
			const cell = cells.get(id);
			return (
				cell &&
				!reserved.has(id) &&
				access.has(id) &&
				!cell.sides.some(({ frontage }) => frontage) &&
				depthOf(cell) > depthOf(front)
			);
		});
		if (rearId) return { frontId, rearId };
	}
}

function readBurgagePlan(
	placed: PlacedParcelHouse,
	cells: ReadonlyMap<string, FineCell>,
	portal: ParcelPortal,
	linearToleranceM: number
) {
	const [a, b] = portal.points;
	const midpoint = readVertexMean(portal.points);
	const portalLength = distance(a, b);
	const depthOf = ({ quad }: FineCell) => {
		const [x, y] = readVertexMean(quad);
		return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / portalLength;
	};
	const { bodies } = placed.build.geometry;
	const builtIds = new Set(
		[...cells.values()].flatMap(({ id, quad }) =>
			bodies.some(({ footprintM }) => measurePolygon(clipToOutline(footprintM, quad)).area > 0)
				? [id]
				: []
		)
	);
	const buildPlan = (path: readonly FineCell[]) => {
		const wings = readWingIds(path, cells, builtIds, depthOf);
		if (!wings) return undefined;
		const courtAccess: CityGrowthCourtAccess = Object.freeze({
			cellIds: Object.freeze(path.map(({ id }) => id)),
			polygons: Object.freeze(path.map(({ quad }) => quad))
		});
		return { ...wings, courtAccess };
	};
	const entries = [...cells.values()]
		.filter((cell) => frontageDistance(cell, midpoint) <= linearToleranceM)
		.sort((x, y) => (x.id < y.id ? -1 : Number(x.id > y.id)));
	for (const entry of entries) {
		const paths = [...readPaths(entry, cells).values()].toSorted(
			(x, y) => depthOf(required(y.at(-1), 'court')) - depthOf(required(x.at(-1), 'court'))
		);
		for (const path of paths) {
			if (path.length === 1) continue;
			const plan = buildPlan(path);
			if (plan) return plan;
		}
	}
}

/** Builds the registered parcel house and reserves a dry portal-to-court route with adjacent wings. */
export function prepareBurgage(
	parcelSite: ParcelSpaceSite,
	linearToleranceM: number,
	era: CityConstructionEra,
	initialHeightM: number,
	seed: number,
	readGround: (ring: readonly Vec2[]) => { lowest: number; highest: number } | undefined
): Burgage | undefined {
	let result: ReturnType<typeof placeParcelStock>;
	try {
		result = placeParcelStock(parcelSite, era.styleId, { height: initialHeightM }, seed);
	} catch (error) {
		if (error instanceof DegenerateParcelError) return undefined;
		throw error;
	}
	if (result.status !== 'placed') return undefined;
	const { space } = result;
	const cells = new Map<string, FineCell>();
	const groundByCell = new Map<string, { lowest: number; highest: number }>();
	for (const cell of space.cells) {
		if (fineCellWidth(cell) < (space.houseRules?.minimumWidthM ?? 0)) continue;
		const ground = readGround(cell.quad);
		if (!ground) continue;
		cells.set(cell.id, cell);
		groundByCell.set(cell.id, ground);
	}
	const plan = readBurgagePlan(result, cells, parcelSite.portal, linearToleranceM);
	return plan && { placed: result, ...plan, groundByCell };
}
