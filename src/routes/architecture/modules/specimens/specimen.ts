import type { SpecimenMassSlot } from '../../../../lib/scene/architecture-projection';
import type { GraphDoc } from '../../../../lib/core/dataflow';
import { readVertexMean, type Bounds3 } from '../../../../lib/core/geometry';
import { required } from '../../../../lib/core/invariant';
import { readBayCells, type CellRef } from '../../../../lib/domain/address-space';
import type { Parcel } from '../../../../lib/domain/cell-space';
import type { AddressLatticeVariant } from '../../../../lib/domain/city-volume';
import {
	readModuleBodies,
	type ModuleBody,
	type Occupancy,
	type PortRef
} from '../../../../lib/domain/module-body';
import { TerrainGrid } from '../../../../lib/domain/terrain-grid';
import {
	createArchitecturePipelineDoc,
	type CoreDockParameters,
	type DockDirection,
	type ExternalStairParameters,
	type HeightBandsParameters,
	type StairStop
} from '../../../../lib/world/architecture-graph';
import type { ArchitectureSite, PlanInput } from '../../../../lib/world/architecture-site';
import type { Drawable } from '../../../../lib/scene/surface';
import type { Site } from '../study-site';

/** A box of plan cells and storeys owned by one module. Cell indices count plan cells from the
 * origin: cell `[0, 0]` spans the first cell size along +X and +Y. Ranges are inclusive. */
export type SpecimenBody = Readonly<{
	module: string;
	x: readonly [number, number];
	y: readonly [number, number];
	levels: readonly [number, number];
}>;

/** The outward direction of a facade in plan. */
export type SpecimenFacing = DockDirection;

/** A level port named by its module, plan cell, storey and facade direction. */
export type SpecimenStop = Readonly<{
	module: string;
	cell: readonly [number, number];
	level: number;
	facing: SpecimenFacing;
	at?: StairStop['at'];
}>;

/** The scene finish of the stair, chosen to sit beside its reference (#212). */
export type SpecimenStairTone = 'ink' | 'ochre';

/** A specimen's external stair and its optional model finish. */
export type SpecimenStair = Omit<ExternalStairParameters, 'stops'> &
	Readonly<{ stops: readonly SpecimenStop[]; tone?: SpecimenStairTone }>;

type PlanCell = readonly [number, number];

/** A rectangle of specimen plan cells, with inclusive bounds. */
type Footprint = Readonly<{ x: SpecimenBody['x']; y: SpecimenBody['y'] }>;

/** Specimen-local masks before conversion to canonical plan-column IDs. */
type SpecimenBand = Readonly<{
	id: string;
	storeys: number;
	footprint: Footprint;
	levelMasks?: Readonly<Record<number, readonly Footprint[]>>;
}>;

type SpecimenDock = Readonly<{
	id: string;
	level: number;
	direction: DockDirection;
	storeys: number;
	footprint: Footprint;
	compact?: Footprint;
}>;

type SpecimenCore = Readonly<{
	id: string;
	cell: PlanCell;
	storeys: number;
	docks: readonly SpecimenDock[];
}>;

/** What a specimen's extra hooks may read: the evaluated (or prepared) site and its seated
 * module bodies in world space. */
export type SpecimenExtraContext = Readonly<{
	site: Site;
	occupancy: Occupancy;
	bodies: readonly ModuleBody[];
}>;

/** One fixed test-house example with its plan, massing, camera and optional stair. Lab
 * specimens may add drawables around the massing, widen the camera focus for them, or hide
 * the base massing and stair to show only their own drawables. */
export type StudySpecimen = Readonly<{
	id: string;
	title: string;
	seed: number;
	site: Readonly<{ lengthM: number; widthM: number; cellSizeM: number }>;
	lattice: AddressLatticeVariant;
	levelHeightM: number;
	storeys: number;
	system: string;
	bodies: readonly SpecimenBody[];
	bands?: readonly SpecimenBand[];
	core?: SpecimenCore;
	massSlots?: Readonly<Record<string, SpecimenMassSlot>>;
	stair?: SpecimenStair;
	camera: Readonly<{
		bearingRad: number;
		elevationRad: number;
		fill: number;
		zoom: number;
		marginM: number;
	}>;
	extraDrawables?: (context: SpecimenExtraContext) => readonly Drawable[];
	extraFocusBounds?: (context: SpecimenExtraContext) => Bounds3 | undefined;
	hideBaseMassing?: boolean;
}>;

const parcelId = 'specimen';

function specimenParcel({ site, storeys, levelHeightM }: StudySpecimen): Parcel {
	const x = site.lengthM / 2;
	const y = site.widthM / 2;
	return {
		id: parcelId,
		corners: [
			{ id: 'front-west', position: [-x, -y] },
			{ id: 'front-east', position: [x, -y] },
			{ id: 'rear-east', position: [x, y] },
			{ id: 'rear-west', position: [-x, y] }
		],
		frontage: [],
		baseZ: 0,
		storeyCount: storeys,
		storeyHeightM: levelHeightM
	};
}

/** The specimen's carrier plan: a square grid on one plot, built from the specimen seed. */
export function createSpecimenPlan(specimen: StudySpecimen): PlanInput {
	const { site, seed, storeys } = specimen;
	const grid = TerrainGrid.create({
		variant: 'square',
		seed,
		parameters: { cellSize: site.cellSizeM },
		site: { length: site.lengthM, width: site.widthM, origin: [0, 0], bearing: 0 },
		heightAt: () => 0
	});
	return {
		kind: 'carrier',
		grid,
		levels: storeys,
		parcelsByPlanCell: new Map(grid.cells.map(({ id }) => [id, [parcelId]]))
	};
}

/** The specimen's canonical pipeline, with resolved level ports for its stair when present. */
export function createSpecimenDoc(
	specimen: StudySpecimen,
	stops: readonly StairStop[] = [],
	massing: Pick<
		Parameters<typeof createArchitecturePipelineDoc>[0],
		'heightBands' | 'coreDock'
	> = {}
): GraphDoc {
	const { stair } = specimen;
	return createArchitecturePipelineDoc({
		addressSpace: {
			lattice: specimen.lattice,
			sizing: { datumZ: 0, levelHeightM: specimen.levelHeightM, maxLevels: specimen.storeys },
			storeys: specimen.storeys
		},
		suggestions: false,
		system: specimen.system,
		...massing,
		...(stair && {
			stair: {
				id: stair.id,
				figure: stair.figure,
				...(stair.widthM !== undefined && { widthM: stair.widthM }),
				...(stair.plinth !== undefined && { plinth: stair.plinth }),
				...(stair.rail !== undefined && { rail: stair.rail }),
				stops
			}
		})
	});
}

/** Adds the specimen plot and its single holding to an addressed site. */
export function readSpecimenSite(site: ArchitectureSite, specimen: StudySpecimen): Site {
	return {
		...site,
		kind: 'carrier',
		latticeVariant: specimen.lattice,
		parcels: [specimenParcel(specimen)],
		rights: [[parcelId]]
	};
}

function readPlanCells(site: Site, cellSizeM: number) {
	const cells = new Map<string, string>();
	for (const { planCellId, corners } of site.columns) {
		const [x, y] = readVertexMean(corners.map(({ position }) => position));
		cells.set(`${Math.floor(x / cellSizeM)},${Math.floor(y / cellSizeM)}`, planCellId);
	}
	return cells;
}

function readMask(plan: ReadonlyMap<string, string>, footprints: readonly Footprint[]) {
	const columns = new Set<string>();
	for (const { x, y } of footprints)
		for (let i = x[0]; i <= x[1]; i++)
			for (let j = y[0]; j <= y[1]; j++)
				columns.add(required(plan.get(`${i},${j}`), `specimen cell ${i},${j}`));
	return [...columns];
}

/** Resolves authored masks into graph parameters, with the smaller cantilever on request. */
export function readSpecimenMassing(site: Site, specimen: StudySpecimen, compact = false) {
	const plan = readPlanCells(site, specimen.site.cellSizeM);
	const heightBands: HeightBandsParameters | undefined = specimen.bands && {
		bands: specimen.bands.map(({ id, storeys, footprint, levelMasks }) => ({
			id,
			storeys,
			columns: readMask(plan, [footprint]),
			...(levelMasks && {
				levelMasks: Object.fromEntries(
					Object.entries(levelMasks).map(([level, masks]) => [level, readMask(plan, masks)])
				)
			})
		}))
	};
	const { core } = specimen;
	const coreDock: CoreDockParameters | undefined = core && {
		id: core.id,
		column: required(plan.get(core.cell.join(',')), 'core column'),
		storeys: core.storeys,
		docks: core.docks.map(({ id, level, direction, storeys, footprint, compact: smaller }) => ({
			id,
			level,
			direction,
			storeys,
			columns: readMask(plan, [compact && smaller ? smaller : footprint])
		}))
	};
	return { heightBands, coreDock };
}

/** Occupies every cell of every specimen box, later boxes overriding earlier ones. */
export function readSpecimenOccupancy(site: Site, specimen: StudySpecimen): Occupancy {
	const plan = readPlanCells(site, specimen.site.cellSizeM);
	const occupancy = new Map<CellRef, string>();
	for (const { module, x, y, levels } of specimen.bodies)
		for (let i = x[0]; i <= x[1]; i++)
			for (let j = y[0]; j <= y[1]; j++)
				for (let level = levels[0]; level <= levels[1]; level++) {
					const column = required(plan.get(`${i},${j}`), `specimen cell ${i},${j}`);
					for (const { id } of readBayCells(site.space, `${column}/level/${level}`))
						occupancy.set(id, module);
				}
	return occupancy;
}

const facings: Readonly<Record<SpecimenFacing, readonly [number, number]>> = {
	'-x': [-1, 0],
	'+x': [1, 0],
	'-y': [0, -1],
	'+y': [0, 1]
};

/** Resolves each specimen stop to the side port on that cell, storey and facade. */
export function readSpecimenStops(
	site: Site,
	specimen: StudySpecimen,
	bodies: readonly ModuleBody[] = readModuleBodies(site, readSpecimenOccupancy(site, specimen))
): StairStop[] {
	const plan = readPlanCells(site, specimen.site.cellSizeM);
	return (specimen.stair?.stops ?? []).map(({ module, cell, level, facing, at }) => {
		const column = required(plan.get(`${cell[0]},${cell[1]}`), `stop cell ${cell.join(',')}`);
		const cells = new Set(readBayCells(site.space, `${column}/level/${level}`).map(({ id }) => id));
		const [dx, dy] = facings[facing];
		const port = bodies
			.find(({ id }) => id === module)
			?.ports.find(
				({ role, frame: { normal } }) =>
					cells.has(role.cell) && normal[0] * dx + normal[1] * dy > 1 - 1e-6
			);
		const ref: PortRef = required(
			port && { module: port.owner, socket: port.socket },
			`stop port ${module} ${cell.join(',')} ${level} ${facing}`
		);
		return at ? { ...ref, at } : ref;
	});
}
