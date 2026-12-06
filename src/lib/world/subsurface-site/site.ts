import type { Vec2 } from '../../core/geometry';
import type { Random } from '../../core/random';
import { encodeKey } from '../../core/ref';
import {
	buildBasementExcavation,
	buildBearingFoundation,
	buildCulturalRemains,
	buildSoilColumn,
	buildSubsurfaceUtility,
	buildUtilityGeometry,
	readFootprint,
	readFootprintTriangles,
	createTerrainSampler,
	type BasementSpec,
	type FootingSpec,
	type RemainsSpec,
	type SoilColumn,
	type SubsurfaceObstacle,
	type TerrainSpec,
	type UtilitySpec
} from '../../domain/subsurface';
import { createVolumePassportRegister } from '../../domain/volume-passport';
import {
	readPlanBounds,
	readPlanCenter,
	readPlanHeights,
	validatePlanBounds,
	type PlanBounds
} from './section-plan';
import { readCulturalRange, shiftColumn } from './site-column';
import { buildSoilSection } from './section';
import { readExcavatedStrata } from './excavation';
import { readSiteParts } from './parts';
import { buildLightWell, type LightWellSpec, type OverheadWork } from './light-wells';
import {
	buildFoundationVolumes,
	buildBasementVolumes,
	buildUtilityVolumes,
	buildRemainsVolume,
	volumeOf
} from './site-passports';

export type SubsurfaceSiteSpec = Readonly<{
	address: string;
	terrain: TerrainSpec;
	groundwaterZ?: number;
	section?: PlanBounds & Readonly<{ floorZ?: number }>;
	footings?: readonly Omit<FootingSpec, 'terrainReliefM'>[];
	basements?: readonly BasementSpec[];
	utilities?: readonly UtilitySpec[];
	culturalPlots?: readonly RemainsSpec[];
	lightWells?: readonly LightWellSpec[];
	overhead?: readonly OverheadWork[];
}>;

function appendLightWells(
	spec: SubsurfaceSiteSpec,
	basements: readonly BasementSpec[],
	terrain: ReturnType<typeof createTerrainSampler>,
	column: SoilColumn,
	obstacles: SubsurfaceObstacle[]
) {
	return (spec.lightWells ?? []).map((well) => {
		const basement = basements.find(({ address }) => address === well.basement);
		if (!basement) throw new RangeError(`Unknown light-well basement ${well.basement}`);
		const built = buildLightWell(well, basement, terrain, column, obstacles, spec.overhead ?? []);
		obstacles.push({ id: well.address, bounds: well.bounds });
		return built;
	});
}

export function buildSubsurfaceSite(spec: SubsurfaceSiteSpec, random: Random) {
	const {
		basements: spaces = [],
		footings: pads = [],
		utilities: services = [],
		culturalPlots: plots = []
	} = spec;
	const terrain = createTerrainSampler(spec.terrain);
	const { datumZ } = spec.terrain;
	const column = buildSoilColumn(spec.address, datumZ, random, spec.groundwaterZ);
	const localColumn = ([x, y]: Vec2) => shiftColumn(column, terrain.sampleTerrainHeight(x, y));
	const basements = spaces.map((item) => {
		const plan = readPlanBounds(item.bounds);
		const { ring } = readFootprint(item.bounds, item.footprint);
		const pieces = item.footprint && readFootprintTriangles(ring);
		const heights = readPlanHeights(terrain, plan, pieces);
		const excavation = buildBasementExcavation(
			shiftColumn(column, Math.min(...heights)),
			item,
			datumZ
		);
		const [bottom, top] = [item.bounds.min[2], item.bounds.max[2]];
		const strata = readExcavatedStrata(terrain, column, plan, bottom, top, pieces);
		const volume = strata.reduce((total, layer) => total + layer.volumeM3, 0);
		if (
			Math.abs(volume - volumeOf(item.bounds, item.footprint)) >
			Math.sqrt(Number.EPSILON) * volume
		)
			throw new RangeError(`Basement ${item.address} exceeds surveyed soil`);
		return { ...excavation, excavation: strata };
	});
	const footings = pads.map((item) => {
		const plan = readPlanBounds(item.contact);
		const { ring, centroid } = readFootprint(item.contact, item.footprint);
		const heights = readPlanHeights(terrain, plan, item.footprint && readFootprintTriangles(ring));
		return buildBearingFoundation(localColumn(item.footprint ? centroid : readPlanCenter(plan)), {
			...item,
			terrainReliefM: Math.max(...heights) - Math.min(...heights)
		});
	});
	const remains = plots.flatMap((plot) => {
		validatePlanBounds(plot);
		const found = buildCulturalRemains(
			readCulturalRange(column, readPlanHeights(terrain, plot)),
			plot,
			random
		);
		return found ? [found] : [];
	});
	const obstacles: SubsurfaceObstacle[] = [
		...[...basements, ...footings].map(({ address, bounds, footprint }) => ({
			id: address,
			bounds,
			footprint
		})),
		...remains.map(({ address, bounds }) => ({ id: address, bounds }))
	];
	for (const { address, contact, footprint } of pads) {
		if (footings.some((footing) => footing.address === address && footing.kind === 'pile'))
			obstacles.push({ id: encodeKey([address, 'pad']), bounds: contact, footprint });
	}
	const lightWells = appendLightWells(spec, basements, terrain, column, obstacles);

	const utilities = services.map((item) => {
		const utility = buildSubsurfaceUtility(item, datumZ, obstacles, {
			terrain,
			columnAt: ([x, y]) => localColumn([x, y])
		});
		obstacles.push(...utility.obstacles);
		return utility;
	});
	const section =
		spec.section && buildSoilSection(terrain, column, spec.section, obstacles, spec.section.floorZ);
	const passports = createVolumePassportRegister([
		...buildFoundationVolumes(footings, spec.address),
		...buildBasementVolumes(basements, spec.address, datumZ),
		...buildUtilityVolumes(utilities, spec.address, terrain),
		...remains.map((r) => buildRemainsVolume(r, datumZ))
	]);
	const parts = readSiteParts(
		section?.parts ?? [],
		pads,
		footings,
		basements,
		remains,
		utilities.map(buildUtilityGeometry)
	);
	return {
		terrain: spec.terrain,
		column,
		section,
		parts,
		basements,
		footings,
		utilities,
		lightWells,
		obstacles,
		remains,
		passports
	};
}
