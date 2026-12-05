/** Module: Ranks plan cells, sets district heights and builds structural lattices. */
import { required } from '../../core/invariant';
import { createBlockInputs, defineParams, resolveParams } from '../../core/params';
import { cityVolumeInputs as inputs, cityscapeConfig } from '../../../config/city-volume';
import type { TerrainGrid } from '../terrain-grid';
import { levelHeight, requireLevelSpacing } from './foundation';
import { requireBuildableGrid } from './columns';
import {
	seedCityscape,
	seedDistricts,
	type DistrictCell,
	type DistrictGrowth,
	type DistrictPlan
} from './districts';
import type { CityCore } from './rank';
import { districtLevels, peakLaw } from './settlement';
import type { CityLattice } from './frame';
/** Coarse level, density and foundation settings. */
export { cityVolumeConfig } from '../../../config/city-volume';

/** Ranks dry ground by distance, corridors, grade and water clearance. */
export {
	/** Ranks ground from independently drawn approaches. */
	cityAccessibility,
	/** Determines which ground an approach may traverse. */
	type CityApproachPolicy
} from './accessibility';
/** Column roof elevation, default level spacing and storeys per structural level. */
export {
	/** Reads the horizontal roof elevation in world meters on the specified plane grid. */
	columnRoof,
	/** Tests a level elevation with the lattice clipping tolerance. */
	readLevelMatch,
	/** Default spacing of common upper level planes, in meters. */
	levelHeight,
	/** The index of a point on the common level grid. */
	planeIndex as readLevelIndex,
	/** Default number of fine storeys per structural level. */
	storeysPerLevel
} from './foundation';
/** Produces a nested city footprint from the accessibility of plan cells. */
export {
	/** Orders growth by access. */
	cityGrowth,
	/** Publication thresholds for the default city. */
	cityGrowthDefaults,
	/** Area needed to publish a new region and the maximum number of regions allowed to start. */
	type CityGrowthPolicy
} from './footprint';

/** Settlement thresholds, fixed district levels, neighbor step limit and the
 * peak law, with their units and reasons. */
export {
	/** Default structural levels for fixed-height districts sharing an eaves line. */
	districtLevels,
	/** Maximum rise between neighboring columns in structural levels. */
	maximumLevelStep,
	/** Peak levels at the city threshold and at the largest valley city, and that city's area. */
	peakLaw,
	/** Built-up area in km² at which a settlement becomes a town or a city. */
	settlementThresholds
} from './settlement';

/** Village, town or city, decided by built-up area. */
export type { SettlementKind } from './settlement';

/** Core frame of the district ranking in world meters and radians, with the short-to-long
 * axis ratio of the city. */
export type { CityCore } from './rank';

/** Cityscape controls. Storeys cap the peak, complexity varies the ridge and taper shapes the distant silhouette. */
export const cityVolumeParams = defineParams({
	storeys: {
		label: 'Peak storeys',
		unit: 'storeys',
		min: /* Exact arithmetic: a building starts at one storey. */ 1,
		max: cityscapeConfig.peakStoreys,
		default: cityscapeConfig.peakStoreys,
		step: /* Exact arithmetic: storeys are whole. */ 1
	},
	complexity: { ...createBlockInputs().complexity, default: inputs.districtComplexityDefaultRatio },
	taper: {
		label: 'Taper',
		unit: '',
		min: -inputs.cityTaperLimitRatio,
		max: inputs.cityTaperLimitRatio,
		default: inputs.cityTaperDefaultRatio,
		step: inputs.cityTaperStepRatio
	}
});

const settlementParams = defineParams({
	height: {
		label: 'Height',
		unit: 'm',
		min: districtLevels.block * levelHeight,
		max: peakLaw.fullLevels * levelHeight,
		default: peakLaw.fullLevels * levelHeight,
		step: levelHeight
	},
	complexity: cityVolumeParams.complexity
});

/** Signed volume in m³ of every solid of a lattice, in solid order. Unknown joints throw. */
export { latticeVolumes } from './lattices';

/** Lattices whose solids are the bays themselves, so every bay side face is framed by members.
 * The other models keep the bays as addresses and build their own solids. */
export { prismVariants } from './frame';

/** Horizontal meters a tapered corner moves per level above its lowest neighbor. */
export { taperStep } from './taper';
/** The continuous retreat or overhang of the city volume, read at any plan address and height. */
export {
	/** Builds a field of horizontal retreat or overhang in world meters. */
	createCityTaper,
	/** The taper field of one city volume. */
	type CityTaper
} from './taper';

/** One closed volume cell of a lattice, owned by one bay, with faces wound outward. */
export {
	/** Counts solid edges incident to more than two faces and edges with inconsistent winding. */
	solidEdgeFaults,
	/** One closed volume cell of a lattice. */
	type LatticeSolid
} from './solid';

export {
	/** The city frame variants followed by the space-filling variants of the architecture study. */
	addressLatticeVariants,
	/** Builds the selected lattice within the envelope of structural columns in world meters. */
	createCityLattice,
	/** Creates a lattice builder that reuses the latest spatial variant and seed survey. */
	createCityLatticeBuilder,
	/** All structural lattice models, in display order. */
	latticeVariants,
	/** Any frame or space-filling variant supported by the addressed architecture site. */
	type AddressLatticeVariant,
	/** Registered city frame variant. */
	type LatticeVariant
} from './lattices';
/** Stable district identity, current density region and height of a plan cell, and the ranked growth data. */
export type {
	/** Density class of a district cell from detached housing to the high-rise center. */
	DistrictKind,
	/** District and density region IDs, building kind, and target level count of one plan cell. */
	DistrictCell,
	/** Ranked plan cell IDs and the reserved fringe for later expansion. */
	DistrictGrowth
} from './districts';

/** Canonical bay, face, and corner addresses. */
export type {
	/** A coarse cell and its boundary in counterclockwise plan order. */
	LatticeBay,
	/** A canonical bay face. */
	BayFace,
	/** A stable lattice point with an XYZ position in meters and optional ground contact. */
	LatticePoint
} from './bay-addresses';
/** Logical child cell, face, and edge addresses for a bisected bay. */
export {
	/** Splits the plan into one kite per corner, then halves each kite vertically. */
	subdivideBay,
	/** A child bay and its six face loops of logical point IDs. */
	type ChildBay,
	/** A child face with an undirected address, a point loop and undirected edge addresses. */
	type ChildBayFace
} from './subdivision';

/** Lattice model name, and the resulting canonical bays, faces, joints, members and solids. */
export type {
	/** Canonical bays, faces, joints, members, and solids of a lattice in world meters. */
	CityLattice
};

/** Validates and detaches columns from caller-owned topology. */
export {
	/** Returns validated columns in input order with immutable structural data. */
	createStructuralColumns,
	/** Returns immutable columns in buildable plan order from a supplied cell assignment. */
	readCityColumns,
	/** One column per plan cell, with its plan scope, district and terrain corners in world meters. */
	type CityColumn,
	/** One plan cell's keyed terrain ring, neighboring cells and nominal level count. */
	type StructuralColumn
} from './columns';

/** Derives the city height profile of one plan from its built-up area, a uint32 seed and the
 * core frame. A village below 1 km² holds detached houses only, a town adds six-storey
 * blocks, a city from 3 km² adds a high-rise center whose peak grows with the area. Cells are
 * ranked outward from the core and filled by area share. A supplied fixed growth order and
 * its future fringe keep earlier cells from moving down. Edge-connected occupied cells keep the
 * earliest founder's address across growth. Density regions group connected cells of one kind.
 * Center columns fall from the peak to the block
 * podium, and no column stands more than three levels above a neighbor. peakHeight is the
 * realized nominal height in meters, measured in whole levels. A grid containing water throws. */
export function createCityDistricts(
	plan: TerrainGrid,
	core: CityCore,
	seed: number,
	parameters?: Readonly<{ height?: number; complexity?: number }>,
	growth?: DistrictGrowth,
	levelHeightM = levelHeight
) {
	requireBuildableGrid(plan);
	if (growth && growth.planScope !== plan.identity.scope)
		throw new RangeError('District growth belongs to a different plan');
	requireLevelSpacing(levelHeightM);
	const requested = parameters?.height;
	const scaled =
		requested === undefined || levelHeightM === levelHeight
			? parameters
			: { ...parameters, height: (requested / levelHeightM) * levelHeight };
	const { height, complexity } = resolveParams(settlementParams, scaled);
	return readDistrictProfile(
		seedDistricts(plan, core, seed, complexity, height / levelHeight, growth),
		levelHeightM
	);
}

/** Builds a compact skyline whose structural planes each represent one storey.
 * Growth rank orders the ridge. Flanks rise to honor a whole-storey edge limit without lowering
 * existing columns as the same growth prefix expands. */
export function createCityscapeDistricts(
	plan: TerrainGrid,
	growth: DistrictGrowth,
	seed: number,
	storeyHeightM: number,
	parameters?: Readonly<{ storeys?: number; complexity?: number }>,
	heightGroups: readonly (readonly string[])[] = []
) {
	requireBuildableGrid(plan);
	if (growth.planScope !== plan.identity.scope)
		throw new RangeError('District growth belongs to a different plan');
	requireLevelSpacing(storeyHeightM);
	const { storeys, complexity } = resolveParams(cityVolumeParams, parameters);
	const profile = seedCityscape(
		plan,
		growth.rankedCellIds,
		seed,
		storeys,
		complexity,
		heightGroups
	);
	return Object.freeze({
		...readDistrictProfile(profile, storeyHeightM),
		peakStoreys: profile.peakLevels,
		maximumNeighborStepStoreys: profile.maximumNeighborStepStoreys
	});
}

function readDistrictProfile(profile: DistrictPlan, levelHeightM: number) {
	return Object.freeze({
		settlement: profile.settlement,
		areaKm2: profile.areaKm2,
		/** Area share of each kind, summing to 1 for a settled plan. An empty plan has all-zero shares. */
		shares: profile.shares,
		peakHeight: profile.peakLevels * levelHeightM,
		/** Reads the frozen district assignment of a plan cell. Unknown cells throw. */
		cell(id: string): DistrictCell {
			return required(profile.cells.get(id), 'district cell');
		}
	});
}

/** Immutable district assignment of one plan. */
export type CityDistricts = ReturnType<typeof createCityDistricts>;

/** Reads or builds one addressed bay using its canonical solid faces and members. */
export {
	/** Builds one addressed bay with canonical solid faces, member profiles and joint anchors. */
	createLatticeBayObject,
	/** Reads a canonical bay and its caps, owned solids, addressed joints and member connections. */
	readLatticeBay
} from './bay-object';

/** Reads a prism containment test for one canonical bay and the surrounding model fill. */
export { readBayFill } from './bay-fill';

export {
	/** Closed convex shell of an axis-aligned box, in the coordinates of the supplied corners. */
	buildBoxPolyhedron,
	/** Keeps the part of a convex shell on the inward side of a plane, capping its cut. */
	clipPolyhedron,
	/** An oriented plane through a point, expressed in the coordinates of its solid. */
	type Plane,
	/** A polyhedron's outward face loops. */
	type Polyhedron
} from './spatial-polyhedron';
