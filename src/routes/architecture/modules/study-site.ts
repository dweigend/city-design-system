import { required } from '../../../lib/core/invariant';
import { parcelEdgeId, type Parcel } from '../../../lib/domain/cell-space';
import type { LatticeVariant } from '../../../lib/domain/city-volume';
import { architectureGraph } from '../../../lib/world/architecture-graph';
import {
	planGridChoices,
	type ArchitectureSite,
	type PlanInput
} from '../../../lib/world/architecture-site';
import { defaults } from '../../../config/module-study';

const {
	parcelWidthM: width,
	parcelDepthM: depth,
	studyStoreyHeightM: levelHeightM,
	storeys
} = defaults;
const carrierSizing = { length: defaults.carrierLengthM, width: defaults.carrierWidthM };

function studyParcel(id: string, x: number, ids: readonly string[]): Parcel {
	const ring = [
		[x, 0],
		[x + width, 0],
		[x + width, depth],
		[x, depth]
	] as const;
	return {
		id,
		corners: ring.map((position, i) => ({ id: ids[i], position })),
		frontage: [parcelEdgeId(ids[0], ids[1])],
		baseZ: 0,
		storeyCount: storeys,
		storeyHeightM: levelHeightM
	};
}

const studyParcels = [
	studyParcel('west', 0, ['west-front', 'seam-front', 'seam-rear', 'west-rear']),
	studyParcel('east', width, ['seam-front', 'east-front', 'east-rear', 'seam-rear'])
];
const sharedRights = [studyParcels.map(({ id }) => id)];

const carrierPlinth: Parcel = {
	id: 'site',
	corners: [
		{ id: 'front-west', position: [-carrierSizing.length / 2, -carrierSizing.width / 2] },
		{ id: 'front-east', position: [carrierSizing.length / 2, -carrierSizing.width / 2] },
		{ id: 'rear-east', position: [carrierSizing.length / 2, carrierSizing.width / 2] },
		{ id: 'rear-west', position: [-carrierSizing.length / 2, carrierSizing.width / 2] }
	],
	frontage: [],
	baseZ: 0,
	storeyCount: storeys,
	storeyHeightM: levelHeightM
};

/** Parcel groups with shared building rights in the sandbox. */
export type BuildingRights = readonly (readonly string[])[];

/** The shared architecture site and the sandbox's display and building-rights inputs. */
export type Site = ArchitectureSite &
	Readonly<{
		kind: PlanInput['kind'];
		parcels: readonly Parcel[];
		rights: BuildingRights;
	}>;

export function createSite(grid: string, lattice: LatticeVariant, rights?: BuildingRights): Site {
	const choice = required(
		planGridChoices.find(({ id }) => id === grid),
		'study plan grid'
	);
	const input: PlanInput =
		choice.kind === 'subgrid'
			? {
					kind: 'subgrid',
					variant: choice.id,
					parcels: studyParcels,
					options: { refinementRounds: defaults.cornerQuadRounds }
				}
			: {
					kind: 'carrier',
					grid: {
						variant: choice.id,
						seed: defaults.carrierSeed,
						parameters: { cellSize: defaults.carrierCellSizeM },
						site: { ...carrierSizing, origin: [0, 0], bearing: 0 },
						heightAt: () => 0
					},
					levels: storeys
				};
	const op = required(architectureGraph.get('address-space'), 'address-space operation');
	const result = op.run(input, { lattice, sizing: { datumZ: 0, levelHeightM } });
	if (!result.ok) throw new RangeError(result.message);
	const site = result.value;
	return {
		...site,
		kind: choice.kind,
		parcels: choice.kind === 'subgrid' ? studyParcels : [carrierPlinth],
		rights:
			rights ?? (choice.kind === 'subgrid' ? sharedRights : [[...site.parcelsByPlanCell.keys()]])
	};
}
