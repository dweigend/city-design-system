import { graphDefaults } from '../architecture-graph';
import type { Op } from '../../core/dataflow';
import { studyVersion } from './study-recipe';
import { readVertexMean } from '../../core/geometry';
import { required } from '../../core/invariant';
import { parcelEdgeId, type Parcel } from '../../domain/cell-space';
import type { AddressLatticeVariant } from '../../domain/city-volume';
import type { BuildingRights, ModuleSite } from '../../domain/module-body';
import { TerrainGrid, type TerrainGridOptions } from '../../domain/terrain-grid';
import { addressSpaceOp } from '../architecture-graph';
import {
	planGridChoices,
	type ArchitectureSite,
	type ParcelSubdivision,
	type PlanInput
} from '../architecture-site';
import { cartesianDepthM, defaults, polygonBlock } from '../../../config/module-study';

const { parcelWidthM: width, parcelDepthM: depth } = defaults;
const { defaultStoreyHeightM: levelHeightM, defaultStoreys: storeys } = graphDefaults;
const datum = /* Exact arithmetic: level site origin and elevation. */ 0;
const half = /* Exact arithmetic: half width and half length. */ 0.5;
const carrierSizing = { length: defaults.carrierLengthM, width: defaults.carrierWidthM };

function studyParcel(id: string, x: number, ids: readonly string[]): Parcel {
	const ring = [
		[x, datum],
		[x + width, datum],
		[x + width, depth],
		[x, depth]
	] as const;
	return {
		id,
		corners: ring.map((position, i) => ({ id: ids[i], position })),
		frontage: [parcelEdgeId(ids[0], ids[1])],
		baseZ: datum,
		storeyCount: storeys,
		storeyHeightM: levelHeightM
	};
}

const studyParcels = [
	studyParcel('west', datum, ['west-front', 'seam-front', 'seam-rear', 'west-rear']),
	studyParcel('east', width, ['seam-front', 'east-front', 'east-rear', 'seam-rear'])
];
const sharedRights = [studyParcels.map(({ id }) => id)];

const carrierPlinth: Parcel = {
	id: 'site',
	corners: [
		{ id: 'front-west', position: [-carrierSizing.length * half, -carrierSizing.width * half] },
		{ id: 'front-east', position: [carrierSizing.length * half, -carrierSizing.width * half] },
		{ id: 'rear-east', position: [carrierSizing.length * half, carrierSizing.width * half] },
		{ id: 'rear-west', position: [-carrierSizing.length * half, carrierSizing.width * half] }
	],
	frontage: [],
	baseZ: datum,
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
		parameters: { cellSize, ...(variant === 'cartesian' && { cartesianDepthM }) },
		site: { ...carrierSizing, origin: [datum, datum], bearing: datum },
		heightAt: () => datum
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
function buildStudyPlan(
	grid: string,
	rights?: BuildingRights,
	subdivision?: ParcelSubdivision
): PlanInput {
	const choice = planGridChoices.find(({ id }) => id === grid);
	if (!choice) throw new RangeError('Unknown study plan grid');
	if (choice.kind === 'subgrid')
		return {
			kind: 'subgrid',
			variant: choice.id,
			parcels: studyParcels,
			rights: rights ?? sharedRights,
			options: { refinementRounds: defaults.cornerQuadRounds }
		};
	// The polygon preset supplies the finished plan, like a direct parcel subgrid.
	if (choice.kind === 'carrier' && subdivision) return nestedPlan(choice.id, subdivision, rights);
	const carrier =
		choice.kind === 'polygons'
			? TerrainGrid.fromPolygons(
					Object.entries(polygonBlock.parcels).map(([id, corners]) => ({
						id,
						ring: corners.map((index) => polygonBlock.corners[index])
					}))
				)
			: TerrainGrid.create(carrierOptions(choice.id, defaults.carrierCellSizeM));
	// The carrier study is one plot on one plinth, so one module may span any of its cells.
	return {
		kind: 'carrier',
		grid: carrier,
		levels: storeys,
		parcelsByPlanCell: new Map(carrier.cells.map(({ id }) => [id, [carrierPlinth.id]]))
	};
}

type StudyPlanParameters = Readonly<{
	version: typeof studyVersion;
	grid: string;
	rights?: BuildingRights;
	subdivision?: ParcelSubdivision;
}>;

export const studySiteOp = {
	id: 'study-site' as const,
	version: '1',
	ports: { inputs: [], outputs: ['plan'] },
	portSpecs: { inputs: [], outputs: [{ name: 'plan', kind: 'plan' }] },
	run(_, params) {
		if (params?.version !== studyVersion)
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned study site parameters'
			};
		try {
			return { ok: true, value: buildStudyPlan(params.grid, params.rights, params.subdivision) };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return { ok: false, code: 'study-site', message: error.message };
		}
	}
} satisfies Op<undefined, PlanInput, StudyPlanParameters>;

/** The study plan used for the sandbox and by the study-site operation. */
export function createStudyPlan(
	grid: string,
	rights?: BuildingRights,
	subdivision?: ParcelSubdivision
) {
	const result = studySiteOp.run(undefined, { version: studyVersion, grid, rights, subdivision });
	if (!result.ok) throw new RangeError(result.message);
	return result.value;
}

/** Uniform lattice sizing of the study. */
export const studySizing = Object.freeze({
	datumZ: datum,
	levelHeightM,
	maxLevels: graphDefaults.maxStoreys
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
			(input.kind === 'subgrid'
				? sharedRights
				: [[...new Set([...site.parcelsByPlanCell.values()].flat())]])
	};
}

export function createSite(
	grid: string,
	lattice: AddressLatticeVariant,
	rights?: BuildingRights,
	subdivision?: ParcelSubdivision
): Site {
	const input = createStudyPlan(grid, rights, subdivision);
	const result = addressSpaceOp.run(input, { lattice, sizing: studySizing });
	if (!result.ok) throw new RangeError(result.message);
	return readStudySite(result.value, input, lattice, rights);
}

export const identifyStudySiteOp = {
	id: 'identify-study-site' as const,
	version: '1',
	ports: { inputs: ['site', 'plan'], outputs: ['site'] },
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'plan', kind: 'plan' }
		],
		outputs: [{ name: 'site', kind: 'study-site' }]
	},
	run({ site, plan }, params) {
		if (params?.version !== studyVersion)
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned study site parameters'
			};
		return { ok: true, value: readStudySite(site, plan, params.lattice) };
	},
	checkpoint: {
		save: () => null,
		restore: (_, { site, plan }, params) => readStudySite(site, plan, params.lattice)
	}
} satisfies Op<
	Readonly<{ site: ArchitectureSite; plan: PlanInput }>,
	Site,
	{ version: typeof studyVersion; lattice: AddressLatticeVariant }
>;
