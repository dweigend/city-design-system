import { readVertexMean } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import { parcelEdgeId, type Parcel } from '../../../lib/domain/cell-space';
import type { AddressLatticeVariant } from '../../../lib/domain/city-volume';
import type { BuildingRights, ModuleSite } from '../../../lib/domain/module-body';
import { TerrainGrid, type TerrainGridOptions } from '../../../lib/domain/terrain-grid';
import { architectureGraph } from '../../../lib/world/architecture-graph';
import {
	planGridChoices,
	type ArchitectureSite,
	type ParcelSubdivision,
	type PlanInput
} from '../../../lib/world/architecture-site';
import { defaults } from '../../../config/module-study';

const {
	parcelWidthM: width,
	parcelDepthM: depth,
	studyStoreyHeightM: levelHeightM,
	defaultStoreys: storeys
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

/** The shared architecture site and the sandbox's display and building-rights inputs. */
export type Site = ArchitectureSite &
	ModuleSite &
	Readonly<{
		kind: PlanInput['kind'];
		latticeVariant: AddressLatticeVariant;
		parcels: readonly Parcel[];
	}>;

function carrierOptions(
	variant: TerrainGridOptions['variant'],
	cellSize: number
): TerrainGridOptions {
	return {
		variant,
		seed: defaults.carrierSeed,
		parameters: { cellSize },
		site: { ...carrierSizing, origin: [0, 0], bearing: 0 },
		heightAt: () => 0
	};
}

function nestedPlan(
	variant: TerrainGridOptions['variant'],
	subdivision: ParcelSubdivision,
	rights: BuildingRights | undefined
): PlanInput {
	const grid = TerrainGrid.create(carrierOptions(variant, defaults.nestedCarrierCellSizeM));
	const positions = new Map(grid.vertices.map(({ id, position }) => [id, position]));
	// Keep the focus on an adjacent pair near the datum, in every carrier family.
	const nearest = grid.cells
		.filter(({ neighbors }) => neighbors.some((neighbor) => neighbor !== null))
		.map((cell) => ({
			cell,
			distance: Math.hypot(
				...readVertexMean(cell.vertexIds.map((id) => required(positions.get(id), 'study corner')))
			)
		}))
		.sort((a, b) => a.distance - b.distance)[0].cell;
	const other = required(
		nearest.neighbors.find((id) => id !== null),
		'study neighbor'
	);
	const parcelIds = [nearest.id, other];
	return {
		kind: 'nested',
		grid,
		variant: subdivision,
		levels: storeys,
		parcelIds,
		sharedRights: rights ?? [parcelIds],
		options: { refinementRounds: defaults.cornerQuadRounds }
	};
}

/** The plan input of a study grid, with the carrier built once so the plan is plain data. */
export function createStudyPlan(
	grid: string,
	rights?: BuildingRights,
	subdivision?: ParcelSubdivision
): PlanInput {
	const choice = required(
		planGridChoices.find(({ id }) => id === grid),
		'study plan grid'
	);
	if (choice.kind === 'subgrid')
		return {
			kind: 'subgrid',
			variant: choice.id,
			parcels: studyParcels,
			rights: rights ?? sharedRights,
			options: { refinementRounds: defaults.cornerQuadRounds }
		};
	if (subdivision) return nestedPlan(choice.id, subdivision, rights);
	const carrier = TerrainGrid.create(carrierOptions(choice.id, defaults.carrierCellSizeM));
	// The carrier study is one plot on one plinth, so one module may span any of its cells.
	return {
		kind: 'carrier',
		grid: carrier,
		levels: storeys,
		parcelsByPlanCell: new Map(carrier.cells.map(({ id }) => [id, [carrierPlinth.id]]))
	};
}

/** Uniform lattice sizing of the study. */
export const studySizing = Object.freeze({
	datumZ: 0,
	levelHeightM,
	maxLevels: defaults.maxStoreys
});

/** Adds the display parcels and building rights of the study to an addressed site. */
export function readStudySite(
	site: ArchitectureSite,
	input: PlanInput,
	lattice: AddressLatticeVariant,
	rights?: BuildingRights
): Site {
	return {
		...site,
		kind: input.kind,
		latticeVariant: lattice,
		parcels: site.parcels ?? (input.kind === 'subgrid' ? studyParcels : [carrierPlinth]),
		rights:
			site.rights ??
			rights ??
			(input.kind === 'subgrid' ? sharedRights : [[...site.parcelsByPlanCell.keys()]])
	};
}

export function createSite(
	grid: string,
	lattice: AddressLatticeVariant,
	rights?: BuildingRights,
	subdivision?: ParcelSubdivision
): Site {
	const input = createStudyPlan(grid, rights, subdivision);
	const op = required(architectureGraph.get('address-space'), 'address-space operation');
	const result = op.run(input, { lattice, sizing: studySizing });
	if (!result.ok) throw new RangeError(result.message);
	return readStudySite(result.value, input, lattice, rights);
}
