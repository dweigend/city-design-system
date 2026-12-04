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
