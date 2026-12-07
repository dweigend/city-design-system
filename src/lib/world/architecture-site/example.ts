import { required } from '../../core/invariant';
import { TerrainGrid } from '../../domain/terrain-grid';
import { parcelEdgeId, type Parcel } from '../../domain/cell-space';
import { createArchitectureSite, type PlanInput } from './index';

export const sizing = { datumZ: 0, levelHeightM: 3 };

export const carrier = {
	seed: 1201,
	parameters: { cellSize: 5 },
	site: { origin: [0, 0], bearing: 0, length: 60, width: 48 },
	heightAt: () => 0
} as const;

export const parcels: readonly Parcel[] = [
	{
		id: 'west',
		corners: [
			{ id: 'a', position: [0, 0] },
			{ id: 'b', position: [12, 0] },
			{ id: 'e', position: [12, 18] },
			{ id: 'f', position: [0, 18] }
		],
		frontage: [parcelEdgeId('a', 'b')],
		baseZ: 0,
		storeyCount: 4,
		storeyHeightM: 3
	},
	{
		id: 'east',
		corners: [
			{ id: 'b', position: [12, 0] },
			{ id: 'c', position: [24, 0] },
			{ id: 'd', position: [24, 18] },
			{ id: 'e', position: [12, 18] }
		],
		frontage: [parcelEdgeId('b', 'c')],
		baseZ: 0,
		storeyCount: 4,
		storeyHeightM: 3
	}
];

export const plan = { kind: 'subgrid', variant: 'frontage-strip', parcels } satisfies PlanInput;

export function example() {
	return createArchitectureSite(plan, 'antiprism', sizing);
}

/** Carrier fixture with enough frontage and depth to split each grid family into strips. */
export const nestedCarrier = {
	...carrier,
	parameters: { cellSize: 20 },
	site: { ...carrier.site, length: 100, width: 84 }
} as const;

/** Two adjoining carrier cells subdivided into strips with a shared holding. */
export function nestedExample() {
	const grid = TerrainGrid.create({ ...nestedCarrier, variant: 'square' });
	const first = grid.cells[0];
	const next = required(
		first.neighbors.find((id) => id !== null),
		'example parcel neighbor'
	);
	const parcelIds = [first.id, next];
	return createArchitectureSite(
		{
			kind: 'nested',
			grid,
			variant: 'frontage-strip',
			levels: 2,
			parcelIds,
			sharedRights: [parcelIds]
		},
		'box',
		sizing
	);
}
