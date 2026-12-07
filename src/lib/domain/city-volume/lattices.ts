import { cityVolumeConfig } from '../../../config/city-volume';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import { createCatalog } from '../../core/catalog';
import type { Vec3 } from '../../core/geometry';
import { antiprism } from './antiprism';
import { addBasementBand } from './basement';
import { validateColumns, type StructuralColumn } from './columns';
import { diagrid } from './diagrid';
import { columnPlanes, levelHeight, requireLevelSpacing } from './foundation';
import { createFrame, prismVariants, type CityLattice, type PrismVariant } from './frame';
import type { PlaneRule } from './plane-joints';
import { createPlaneLattice } from './plane-lattice';
import { solidVolume } from './solid';
import { createSpatialLattice } from './spatial-lattice';
import {
	spatialCells,
	spatialLatticeVariants,
	spatialSources,
	type SpatialLatticeVariant
} from './spatial-source';
import { tree } from './tree';

type Build = (
	columns: readonly StructuralColumn[],
	datumZ: number,
	levelHeightM: number
) => CityLattice;

const prisms =
	(variant: PrismVariant): Build =>
	(columns, datumZ, levelHeightM) =>
		createFrame(columns, datumZ, variant, levelHeightM);
const planes =
	(rule: PlaneRule): Build =>
	(columns, datumZ, levelHeightM) =>
		createPlaneLattice(columns, datumZ, rule, levelHeightM);

/** Every lattice model in display order, prisms first. */
const builders = createCatalog({
	rows: [
		...prismVariants.map((id) => ({ id, build: prisms(id) })),
		{ id: 'antiprism', build: planes(antiprism) },
		{ id: 'diagrid', build: planes(diagrid) },
		{ id: 'tree', build: planes(tree) }
	] as const
});

/** Registered lattice construction variant. */
export type LatticeVariant = (typeof builders.ids)[number];
export const latticeVariants = builders.ids;

/** The city frame variants followed by the space-filling variants of the architecture study. */
export const addressLatticeVariants = Object.freeze([
	...latticeVariants,
	...spatialLatticeVariants
]);

/** Any frame or space-filling variant supported by the addressed architecture site. */
export type AddressLatticeVariant = (typeof addressLatticeVariants)[number];

function createLattice(
	columns: readonly StructuralColumn[],
	datumZ: number,
	variant: LatticeVariant,
	levelHeightM: number
) {
	return builders.get(variant).build(columns, datumZ, levelHeightM);
}

/** Signed volume in m³ of every solid of a lattice, in solid order. */
export function latticeVolumes(lattice: CityLattice) {
	const positions = new Map<string, Vec3>(lattice.nodes.map(({ id, position }) => [id, position]));
	const position = (id: string) => {
		const found = positions.get(id);
		if (!found) throw new RangeError(`Unknown lattice joint ${id}`);
		return found;
	};
	return lattice.solids.map((solid) => solidVolume(solid, position));
}

function isSpatialLatticeVariant(variant: AddressLatticeVariant): variant is SpatialLatticeVariant {
	return spatialLatticeVariants.some((id) => id === variant);
}

type ReadSpatialCells = (
	variant: SpatialLatticeVariant,
	seed: number
) => ReturnType<typeof spatialCells>;

const readSpatialCells: ReadSpatialCells = (variant, seed) =>
	spatialCells(spatialSources[variant], seed);

function buildCityLattice(
	readCells: ReadSpatialCells,
	columns: readonly StructuralColumn[],
	datumZ: number,
	variant: AddressLatticeVariant = 'box',
	{
		levelHeightM = levelHeight,
		maxLevels = cityVolumeConfig.maximumColumnLevels,
		spatialSeed = spatialLatticeConfig.spatialSeed,
		basement = false,
		spatialScopes
	}: Readonly<{
		levelHeightM?: number;
		maxLevels?: number;
		spatialSeed?: number;
		/** Adds one storey below the exposed floors at the datum. */
		basement?: boolean;
		/** Plan cells in the same scope may share a spatial cell within a storey. */
		spatialScopes?: ReadonlyMap<string, string>;
	}> = {}
): CityLattice {
	if (!Number.isFinite(datumZ)) throw new RangeError('Expected a finite city datum');
	requireLevelSpacing(levelHeightM);
	validateColumns(columns, maxLevels);
	for (const column of columns) columnPlanes(column, datumZ, levelHeightM);
	const lattice = isSpatialLatticeVariant(variant)
		? createSpatialLattice(
				columns,
				datumZ,
				variant,
				levelHeightM,
				readCells(variant, spatialSeed),
				spatialScopes
			)
		: createLattice(columns, datumZ, variant, levelHeightM);
	return basement ? addBasementBand(lattice) : lattice;
}

/** Builds a lattice from structural columns in plan order. Its base follows the terrain and
 * upper planes use the supplied spacing above datumZ, in meters. The level cap counts levels
 * above each foundation. Spatial variants retain the bay envelope and its provenance, and only
 * the Voronoi and octree fields draw from the optional unsigned spatialSeed. Returns a detached
 * frozen result, and throws RangeError for invalid inputs or unrepresentable spatial fragments. */
export const createCityLattice = buildCityLattice.bind(undefined, readSpatialCells);

/** Builds detached lattices while reusing source tiles for the most recent spatial variant and
 * seed. Source tiles are in lattice coordinates and can be clipped by each new site in isolation. */
export function createCityLatticeBuilder(): typeof createCityLattice {
	let latest:
		| { variant: SpatialLatticeVariant; seed: number; read: ReturnType<ReadSpatialCells> }
		| undefined;
	return buildCityLattice.bind(undefined, (variant, seed) => {
		if (!latest || latest.variant !== variant || latest.seed !== seed)
			latest = { variant, seed, read: readSpatialCells(variant, seed) };
		return latest.read;
	});
}
