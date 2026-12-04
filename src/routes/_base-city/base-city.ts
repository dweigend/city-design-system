import type { Vec2, Vec3 } from '../../lib/core/geometry';
import { readStoreyElevation } from '../../lib/domain/cell-space';
import { cityVolumeParams, readCityColumns } from '../../lib/domain/city-volume';
import {
	cityPresentation,
	projectCityPlan,
	projectCityTerrain,
	readCityStock,
	readCitySubjectPoints,
	type CityDrawable
} from '../../lib/scene/city-volume-projection';
import type { DisplayLevel } from '../../lib/scene/focus';
import type { View } from '../../lib/scene/stage';
import {
	cityParcelBudget,
	cityscapeRecipe,
	citySiteParams,
	createCitySite,
	readCityGrid,
	readCityParcels,
	readCityscapeDistricts,
	readCitySeed,
	riverCityRecipe
} from '../../lib/world/city-site';
import type { PlacedParcelHouse } from '../../lib/world/house-site';
import { readCityFit, readCitySubject } from '../city/city';

/** Largest number of houses a chapter may stand on: the upper end of the City parcel budget. */
export const baseCityHouseLimit = cityParcelBudget.max;

/** One house of the base city: its roof cells in the local frame of the picture, its tallest
 * roof and the middle of its lane frontage on the ground, all in meters. */
export type BaseCityHouse = Readonly<{
	index: number;
	portalId: string;
	/** Middle of the frontage in world XY, where the house meets its lane. */
	door: Vec2;
	groundZ: number;
	roofZ: number;
	/** Roof of the occupied cell nearest the door: its elevation and its middle in the local
	 * frame. A house without occupied cells keeps the door on the ground. */
	front: Readonly<{ center: Vec2; topZ: number }>;
	/** Occupied cells with the elevation of their roof: `outline` in the local frame of the
	 * picture and `footprint` in world XY. */
	roofs: readonly Readonly<{
		outline: readonly Vec2[];
		footprint: readonly Vec2[];
		topZ: number;
	}>[];
}>;

function readMiddle(outline: readonly Vec2[]): Vec2 {
	let x = 0;
	let y = 0;
	for (const [px, py] of outline) {
		x += px;
		y += py;
	}
	return [x / outline.length, y / outline.length];
}

function readHouses(
	buildings: readonly PlacedParcelHouse[],
	toLocal: (x: number, y: number) => Vec2
): BaseCityHouse[] {
	return buildings.map(({ portal, space, house, groundZ }, index) => {
		const roofs = house.cells.flatMap(({ fromStorey, toStorey }, cell) =>
			toStorey > fromStorey
				? [
						{
							outline: space.cells[cell].quad.map(([x, y]) => toLocal(x, y)),
							footprint: space.cells[cell].quad,
							topZ: readStoreyElevation(space, toStorey)
						}
					]
				: []
		);
		const [[ax, ay], [bx, by]] = portal.points;
		const door: Vec2 = [(ax + bx) / 2, (ay + by) / 2];
		const nearest = roofs
			.map((roof) => ({ roof, middle: readMiddle(roof.footprint) }))
			.sort(
				(a, b) =>
					Math.hypot(a.middle[0] - door[0], a.middle[1] - door[1]) -
					Math.hypot(b.middle[0] - door[0], b.middle[1] - door[1])
			)[0];
		return {
			index,
			portalId: portal.id,
			door,
			groundZ,
			roofZ: Math.max(groundZ, ...roofs.map(({ topZ }) => topZ)),
			front: nearest
				? { center: readMiddle(nearest.roof.outline), topZ: nearest.roof.topZ }
				: { center: toLocal(...door), topZ: groundZ },
			roofs
		};
	});
}

/**
 * Builds the one small city every chapter after Landscape stands on: the City chapter's default
 * valley, organic plan, parcel budget and skyline for a seed, with its occupied houses. The same
 * seed returns the same city on every page, so each chapter adds a layer to one picture.
 */
export function readBaseCity(seedText?: number | string | null) {
	const seed = readCitySeed(seedText);
	const site = createCitySite(undefined, { seed, recipe: cityscapeRecipe });
	const layout = readCityGrid(
		site,
		citySiteParams.citySize.default,
		'organic',
		seed,
		cityParcelBudget.default
	);
	const { levelHeightM, storeysPerLevel } = site.recipe ?? riverCityRecipe;
	const terrain = projectCityTerrain(site, layout.grid, layout.plan);
	const districts = readCityscapeDistricts(site, layout, {
		storeys: cityVolumeParams.storeys.default,
		complexity: cityVolumeParams.complexity.default
	});
	const columns = readCityColumns(layout.grid, districts, cityVolumeParams.storeys.max);
	const holdings = readCityParcels(site, layout);
	const { planLines, parcelDrawables } = projectCityPlan(
		terrain,
		layout.selectedCrossings,
		holdings
	);
	const ground = [...terrain.drawables, ...planLines, ...parcelDrawables];
	const stock = readCityStock(site, layout, holdings, columns, terrain, ground);
	const houses = readHouses(stock.readBuildings(), terrain.toLocal);
	const relief = site.valley.parameters.relief;
	const tiles: readonly CityDrawable[] = stock.drawables;

	return {
		seed,
		readBuildings: stock.readBuildings,
		readConnectionDetails(snapshot: Parameters<typeof stock.readDetails>[0]) {
			const iterator = stock.readDetails(snapshot);
			let next = iterator.next();
			while (!next.done) next = iterator.next();
			return next.value;
		},
		site,
		layout,
		holdings,
		districts,
		columns,
		terrain,
		ground,
		tiles,
		houses,
		relief,
		/** Ground and houses in the order the presentation styles them. */
		drawables: [...ground, ...tiles],
		/** A world point in the local frame of the picture. */
		toLocal: ([x, y, z]: Vec3): Vec3 => [...terrain.toLocal(x, y), z],
		/** Frames the skyline as the City chapter does. `landmarks` are local points of a chapter's
		 * own layer that must stay in the picture. */
		readFit(view: View, landmarks: readonly Vec3[] = []) {
			function* points() {
				yield* readCitySubjectPoints(columns, layout.datumZ, terrain, levelHeightM);
				yield* landmarks;
			}
			return readCityFit(relief, readCitySubject(view, relief, points()), undefined, [0, 0]);
		},
		/** Styles ground and houses at true scale. `readLevel` names how each subsystem is drawn. */
		present(
			readLevel: (part: string) => DisplayLevel,
			envelope = tiles,
			connectionLayers?: Pick<
				Parameters<typeof cityPresentation>[0],
				'connections' | 'showConnections'
			>
		) {
			return cityPresentation({
				terrain: ground,
				envelope,
				...connectionLayers,
				members: [],
				focus: { readLevel },
				peak: stock.peakHeightM,
				relief,
				trueScale: true,
				maxProfileScale: terrain.autoHeightScale,
				levelHeightM,
				storeysPerLevel,
				taper: 0
			});
		}
	};
}

/** The shared base city with its houses, ground and framing. */
export type BaseCity = ReturnType<typeof readBaseCity>;
