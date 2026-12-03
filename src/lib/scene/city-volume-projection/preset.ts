import { keepLatest } from '../../core/derive';
import type { Vec3 } from '../../core/geometry';
import { defineChoice, type InputValues } from '../../core/params';
import {
	cityVolumeParams,
	columnRoof,
	readCityColumns,
	type CityColumn,
	type LatticeVariant
} from '../../domain/city-volume';
import { valleyParams } from '../../domain/valley';
import {
	cityLatticesByPlan,
	cityParcelBudget,
	cityPlanVariants,
	citySiteParams,
	cityscapeRecipe,
	createCitySite,
	readCityGrid,
	readCityParcels,
	readCityscapeDistricts,
	riverCityRecipe,
	type CityPlanVariant
} from '../../world/city-site';
import type { Drawable } from '../surface';
import type { CityDrawable } from './drawable';
import type { CityContent } from './focus';
import { projectCityTerrain } from './terrain';

const layout = 'Plan and focus';
const settlement = 'Settlement';
const terrainGroup = 'Terrain and profile';
const gridLabels: Record<CityPlanVariant, string> = {
	organic: 'Organic',
	square: 'Square',
	hex: 'Hexagon',
	triangle: 'Triangle',
	bands: 'Axes',
	contour: 'Contour',
	voronoi: 'Voronoi'
};
const latticeLabels: Record<LatticeVariant, string> = {
	box: 'Box',
	braced: 'Braced',
	centered: 'Body-centered',
	tetrahedral: 'Tetrahedral',
	antiprism: 'Antiprism',
	diagrid: 'Diagrid',
	tree: 'Tree'
};

export const cityStudyInputs = {
	grid: defineChoice({
		label: 'Plan grid',
		group: layout,
		default: 'organic',
		options: cityPlanVariants.map((value) => ({ value, label: gridLabels[value] }))
	}),
	parcels: { ...cityParcelBudget, group: settlement, commit: 'release' },
	storeys: { ...cityVolumeParams.storeys, group: settlement, commit: 'release' },
	complexity: { ...cityVolumeParams.complexity, group: settlement, commit: 'release' },
	seed: citySiteParams.seed,
	city: citySiteParams.citySize,
	sinuosity: { ...valleyParams.sinuosity, group: terrainGroup, commit: 'release' },
	relief: { ...valleyParams.relief, group: terrainGroup, commit: 'release' },
	runoff: { ...valleyParams.runoff, group: terrainGroup, commit: 'release' }
} as const;

export const cityLatticeInput = defineChoice({
	label: 'Lattice',
	group: layout,
	default: cityLatticesByPlan.organic[0],
	options: cityLatticesByPlan.organic.map((value) => ({ value, label: latticeLabels[value] }))
});

type Terrain = ReturnType<typeof projectCityTerrain>;

export function projectCityPlan(
	terrain: Pick<Terrain, 'projectWetPlan' | 'projectParcels'>,
	crossings: Parameters<Terrain['projectWetPlan']>[0],
	holdings: Parameters<Terrain['projectParcels']>[0]
) {
	return {
		planLines: terrain.projectWetPlan(crossings, holdings.mergedUnits),
		parcelDrawables: terrain.projectParcels(holdings)
	};
}

type StudyInput = InputValues<typeof cityStudyInputs>;
type SiteInput = Pick<StudyInput, 'seed' | 'sinuosity' | 'relief' | 'runoff'>;
type PlanInput = Pick<StudyInput, 'grid' | 'city' | 'parcels'> & SiteInput;

export function createCityStudy() {
	const prepare = keepLatest((settings: SiteInput) =>
		createCitySite(undefined, { ...settings, recipe: cityscapeRecipe })
	);
	const project = keepLatest(({ grid, city: size, parcels, ...settings }: PlanInput) => {
		const city = prepare(settings);
		const plan = readCityGrid(city, size, grid, settings.seed, parcels);
		const holdings = readCityParcels(city, plan);
		const terrain = projectCityTerrain(city, plan.grid, plan.plan);
		const { planLines, parcelDrawables } = projectCityPlan(
			terrain,
			plan.selectedCrossings,
			holdings
		);
		const ground = [...terrain.drawables, ...planLines, ...parcelDrawables];
		return { city, plan, holdings, terrain, ground, recipe: city.recipe ?? riverCityRecipe };
	});
	return ({
		storeys,
		complexity,
		seed,
		grid,
		city,
		parcels,
		sinuosity,
		relief,
		runoff
	}: StudyInput) => {
		const base = project({ seed, grid, city, parcels, sinuosity, relief, runoff });
		const districts = readCityscapeDistricts(base.city, base.plan, { storeys, complexity });
		const columns = readCityColumns(base.plan.grid, districts, cityVolumeParams.storeys.max);
		return { ...base, districts, columns };
	};
}

export function* readCitySubjectPoints(
	columns: readonly CityColumn[],
	datumZ: number,
	terrain: Pick<Terrain, 'toLocal'>,
	levelHeightM: number
): IterableIterator<Vec3> {
	for (const column of columns) {
		const { corners, neighbors } = column;
		const roof = columnRoof(column, datumZ, levelHeightM);
		for (const [
			index,
			{
				position: [x, y, z]
			}
		] of corners.entries()) {
			const local = terrain.toLocal(x, y);
			yield [...local, roof];
			const previous = index === 0 ? neighbors.length - 1 : index - 1;
			if (neighbors[index] === null || neighbors[previous] === null) yield [...local, z];
		}
	}
}

export type CityBodyData = Omit<CityDrawable, keyof Drawable>;

export type CityStageData = Readonly<{
	groundCount: number;
	envelopeCount: number;
	memberCount: number;
	shares: CityContent['shares'];
	relief: number;
	maxProfileScale: number;
	peak: number;
	levelHeightM: number;
	storeysPerLevel: number;
}>;

type Study = ReturnType<ReturnType<typeof createCityStudy>>;
type Layers = {
	envelope?: readonly CityDrawable[];
	members?: readonly Drawable[];
	connections?: readonly Drawable[];
	peak?: number;
};

export function projectCityStudy(
	study: Study,
	stage: { label: string; landscape: true },
	{ envelope = [], members = [], connections = [], peak = study.districts.peakHeight }: Layers = {}
) {
	const { city, columns, districts, ground, holdings, plan, recipe, terrain } = study;
	const { levelHeightM, storeysPerLevel } = recipe;
	const metadata: CityStageData = {
		groundCount: ground.length,
		envelopeCount: envelope.length,
		memberCount: members.length,
		shares: districts.shares,
		relief: city.valley.parameters.relief,
		maxProfileScale: terrain.autoHeightScale,
		peak,
		levelHeightM,
		storeysPerLevel
	};
	return {
		stage: {
			...stage,
			city: metadata,
			points: [...readCitySubjectPoints(columns, plan.datumZ, terrain, levelHeightM)]
		},
		drawables: [
			...ground,
			...envelope.map(({ kind, levels, drawn, role, shellLayer, boxShade, ...part }) => ({
				...part,
				cityBody: { kind, levels, drawn, role, shellLayer, boxShade } satisfies CityBodyData
			})),
			...members,
			...connections
		],
		readings: [
			{
				id: 'area',
				label: 'Built-up area',
				value: plan.areaKm2,
				unit: 'km²',
				precision: /* Exact arithmetic: read the area in hundredths of a square kilometer. */ 2
			},
			{ id: 'parcels', label: 'Parcels', value: holdings.parcels.length },
			{
				id: 'peak',
				label: 'Peak',
				value: peak,
				unit: 'm',
				precision: /* Exact arithmetic: read the peak in whole meters. */ 0
			}
		]
	};
}

export function readCityStudyLayers<T extends object>(
	city: CityStageData,
	drawables: readonly (T & { readonly cityBody?: CityBodyData })[]
) {
	const { groundCount, envelopeCount, memberCount } = city;
	const memberStart = groundCount + envelopeCount;
	const connectionStart = memberStart + memberCount;
	const invalidLayers =
		'City layers must list ground, city bodies, members and connections in order';
	if (
		![groundCount, envelopeCount, memberCount].every(
			(count) => Number.isSafeInteger(count) && count >= 0
		) ||
		connectionStart > drawables.length
	)
		throw new RangeError(invalidLayers);
	const terrain = drawables.slice(0, groundCount);
	const members = drawables.slice(memberStart, connectionStart);
	const connections = drawables.slice(connectionStart);
	const envelope = drawables.slice(groundCount, memberStart).map(({ cityBody, ...part }) => {
		if (!cityBody) throw new RangeError(invalidLayers);
		return { ...part, ...cityBody };
	});
	if ([terrain, members, connections].some((layer) => layer.some(({ cityBody }) => cityBody)))
		throw new RangeError(invalidLayers);
	return { ...city, terrain, envelope, members, connections };
}
