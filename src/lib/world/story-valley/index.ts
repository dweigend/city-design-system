/** Module: Composes the dated growth of a single seeded river settlement. */

import { defaults } from '../../../config/story-valley';
import { Random } from '../../core/random';
import { required } from '../../core/invariant';
import type { Vec2 } from '../../core/geometry';
import type { Part } from '../../core/object';
import type { StoreyProgram } from '../../domain/cell-space';
import { buildDatedStoreys } from '../city-growth';
import type { BodyId } from '../house';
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
	bodyId?: BodyId;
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
	base: number
) {
	const [x, y] = center;
	const half = sideM / 2;
	const outline: readonly Vec2[] = [
		[x - half, y - half],
		[x + half, y - half],
		[x + half, y + half],
		[x - half, y + half]
	];
	const part = {
		id: `${id}/storey/${datumIndex}`,
		slot: 'mass',
		shape: { kind: 'prism', polygon: outline, base, top: base + storeyHeightM } as const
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
	const first = createStorey(id, datumIndex, builtYear, use, [x, y], sideM, base);
	const plinthId = `${id}/plinth/${datumIndex}`;
	const lowGround = Math.min(...ground);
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
				base + level * storeyHeightM
			)
		);
	}
	const prefixes = new Map<number, ReturnType<typeof buildPrefix>>();
	const builtParts = new Map<string, ReturnType<typeof createStorey>['part']>();
	function buildPrefix(count: number) {
		const occupied = storeys.slice(0, count);
		const {
			byStorey,
			build: { checks }
		} = buildDatedStoreys(
			occupied.map(({ part }) => part),
			'neutral',
			seed
		);
		const fitted = occupied.map(({ part, ...record }) => {
			const { bodyId, shape } = required(byStorey.get(part.id), 'story storey body');
			const built = builtParts.get(part.id) ?? { ...part, shape };
			builtParts.set(part.id, built);
			return { ...record, bodyId, part: built };
		});
		const base = fitted[0].part.shape;
		const plinth = builtParts.get(plinthId) ?? {
			...first.part,
			id: plinthId,
			shape: { ...base, base: lowGround, top: base.base }
		};
		builtParts.set(plinthId, plinth);
		return { checks, storeys: [{ ...first, part: plinth }, ...fitted] };
	}
	return {
		id,
		siteId,
		builtYear,
		seed,
		storeys,
		at(year: StoryYear) {
			const count = storeys.filter(({ builtYear }) => builtYear <= year).length;
			const prefix = prefixes.get(count) ?? buildPrefix(count);
			prefixes.set(count, prefix);
			return {
				id,
				siteId,
				builtYear,
				seed,
				checks: prefix.checks,
				parts: prefix.storeys.map((record): StoryPart => ({
					...record,
					phase: phaseAt(record.builtYear, year)
				}))
			};
		}
	};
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
			.map((building) => building.at(year))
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
