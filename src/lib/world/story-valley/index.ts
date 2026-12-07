/** Module: Composes the dated growth of a single seeded river settlement. */

import { defaults } from '../../../config/story-valley';
import { Random } from '../../core/random';
import { required } from '../../core/invariant';
import type { Vec2 } from '../../core/geometry';
import type { Part } from '../../core/object';
import type { StoreyProgram } from '../../domain/cell-space';
import { buildStockStorey } from '../city-growth';
import { createCitySite, riverCityRecipe, type CitySite } from '../city-site';
import { createStoryReach } from './reach';

/** The authored event years of the valley, in chronological order. */
export const storyYears =
	/* Exact arithmetic: authored calendar dates, not simulation settings. */ [
		1955, 1985, 2012, 2030
	] as const;

/** One of the four recorded events in the fixed valley. */
export type StoryYear = (typeof storyYears)[number];

/** A dated, datum-addressed construction part and its state in the selected view. */
export type StoryPart = Readonly<{
	part: Part;
	builtYear: StoryYear;
	datumIndex: number;
	phase: StoreyProgram['phase'];
	use: StoreyProgram['use'];
}>;

/** A dated infrastructure segment of a river crossing and its state in the selected view. */
export type StoryCrossingPart = Readonly<{
	part: Part;
	builtYear: StoryYear;
	phase: StoreyProgram['phase'];
}>;

const [settlement, crossingYear, infill, handover] = storyYears;
const hallId = 'riverside-hall';
const storeyHeightM = required(riverCityRecipe.storeyHeightM, 'uniform story storey height');

function createStorey(
	id: string,
	datumIndex: number,
	builtYear: StoryYear,
	use: StoryPart['use'],
	center: Vec2,
	sideM: number,
	base: number,
	seed: number
) {
	const [x, y] = center;
	const half = sideM / 2;
	const outline: Vec2[] = [
		[x - half, y - half],
		[x + half, y - half],
		[x + half, y + half],
		[x - half, y + half]
	];
	const part = {
		id: `${id}/storey/${datumIndex}`,
		slot: 'mass',
		shape: buildStockStorey(outline, base, base + storeyHeightM, 'neutral', seed)
	};
	return { part, datumIndex, builtYear, use };
}

function phaseAt(builtYear: StoryYear, year: StoryYear): StoryPart['phase'] {
	return builtYear === year ? 'addition' : 'retained';
}

type Plot = ReturnType<typeof createStoryReach>['plots'][number];

function createBuilding(
	site: CitySite,
	datumZ: number,
	{ id: siteId, center: [x, y], sideM }: Plot,
	{ builtYear, seed, isHall }: { builtYear: StoryYear; seed: number; isHall: boolean }
) {
	const id = isHall ? hallId : `holding/${siteId}`;
	const half = sideM / 2;
	const ground = [
		site.sampleGround(x, y).height,
		...[-half, half].flatMap((dx) =>
			[-half, half].map((dy) => site.sampleGround(x + dx, y + dy).height)
		)
	];
	const datumIndex = Math.ceil((Math.max(...ground) - datumZ) / storeyHeightM);
	const base = datumZ + datumIndex * storeyHeightM;
	let use: StoryPart['use'] = 'housing';
	if (isHall) use = 'public';
	else if (builtYear === crossingYear) use = 'workshop';
	const random = Random.create({ seed });
	const first = createStorey(
		id,
		datumIndex,
		builtYear,
		use,
		[x, y],
		sideM,
		base,
		random.derive(datumIndex.toString()).seed
	);
	const plinth: Part = {
		id: `${id}/plinth/${datumIndex}`,
		slot: 'mass',
		shape: { ...first.part.shape, base: Math.min(...ground), top: base }
	};
	const storeys = [first];
	const added = isHall ? defaults.storyHallStoreys : Number(builtYear === infill);
	const upperSideM = sideM * defaults.storyUpperWidthShare;
	for (let level = 1; level <= added; level++) {
		storeys.push(
			createStorey(
				id,
				datumIndex + level,
				isHall ? handover : builtYear,
				isHall ? 'office' : use,
				[x, y],
				upperSideM,
				base + level * storeyHeightM,
				random.derive((datumIndex + level).toString()).seed
			)
		);
	}
	return { id, siteId, builtYear, seed, plinth, storeys };
}

/** Builds one seeded valley, its dated snapshots, and the resolved hall adoption at handover.
 * The geometric record is created once from dry plan cells and a permanent vertical datum.
 * Reading an earlier year removes future work and changes only the display phase of the remainder. */
export function createStoryValley() {
	const seed = defaults.storyValleySeed;
	const site = createCitySite(undefined, { seed });
	const { window, plots, datumZ, bridge, crossingId, headIds } = createStoryReach(site, seed);
	const [firstCount, secondCount] = defaults.storyBuildingsByEvent;
	const random = Random.create({ seed });
	const buildings = plots.map((plot, index) =>
		createBuilding(site, datumZ, plot, {
			isHall: index === 0,
			builtYear: index < firstCount ? settlement : index < secondCount ? crossingYear : infill,
			seed: random.derive(plot.id).seed
		})
	);
	const crossingParts = bridge.parts.map((part) => ({ part, builtYear: crossingYear }));
	const snapshots = storyYears.map((year) => ({
		year,
		crossings:
			year >= crossingYear
				? [
						{
							id: crossingId,
							headIds,
							builtYear: crossingYear,
							footprint: bridge.footprint,
							parts: crossingParts
								.filter(({ builtYear }) => builtYear <= year)
								.map((record): StoryCrossingPart => ({
									...record,
									phase: phaseAt(record.builtYear, year)
								}))
						}
					]
				: [],
		buildings: buildings
			.filter(({ builtYear }) => builtYear <= year)
			.map(({ storeys, plinth, ...building }) => ({
				...building,
				parts: [
					{ ...storeys[0], part: plinth },
					...storeys.filter(({ builtYear }) => builtYear <= year)
				].map((record) => ({ ...record, phase: phaseAt(record.builtYear, year) }))
			}))
	}));
	const hall = buildings[0];
	return {
		seed,
		valley: site.valley,
		window,
		snapshots,
		adoption: {
			buildingId: hall.id,
			retainedPartId: hall.storeys[0].part.id,
			additionPartId: hall.storeys[1].part.id
		}
	};
}
