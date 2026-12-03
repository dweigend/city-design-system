import { expect, spyOn, test } from 'bun:test';
import { readCityStock } from '$lib/scene/city-volume-projection';
import { readCityColumns } from '../../lib/domain/city-volume';
import { projectCityTerrain } from '../../lib/scene/city-volume-projection';
import { readDrawableTriangleCount } from '../../lib/scene/surface';
import {
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityParcels,
	readCitySeed
} from '../../lib/world/city-site';
import { readVerticalCity } from '../../lib/world/vertical-city';
import { defaults } from '../../config/town-review';
import * as houseCourt from '../../lib/domain/house-court';
import { createTownReview, townFocus } from './town';
import { createTownStock, townHouseSetup } from './stock';
import { readStoreyElevation } from '../../lib/domain/cell-space';
import { houseUseColors } from '../../lib/scene/house-projection';
import { readCityParkMask } from '../../lib/world/house-site';
import { townStage } from '../architecture/town';
import { createTownParks } from './parks';

type TownReview = ReturnType<typeof createTownReview>;
type DetailPass = ReturnType<TownReview['createDetailPass']>;

function expectFocusBudgets(town: Pick<TownReview, 'draw'>) {
	const byFocus = Object.fromEntries(
		townFocus.choices.map((focus) => [focus, readDrawableTriangleCount(town.draw(focus))])
	);
	for (const triangles of Object.values(byFocus)) expect(triangles).toBeLessThanOrEqual(250_000);
	return byFocus;
}

test('only a confirmed silhouette can start a capped and cancellable detail pass', () => {
	const assemblies = spyOn(houseCourt, 'createHouseAssembly');
	const objects = spyOn(houseCourt, 'createHouseObject');
	const fullBuilds = () =>
		[...assemblies.mock.calls, ...objects.mock.calls].filter(([, , detail]) => detail === 'full');
	try {
		const town = createTownReview();
		expectFocusBudgets(town);
		const first = town.draw('houses');
		expect(town.draw('paths').some(({ id }) => id.includes('/glazing/'))).toBe(false);
		expect(town.figures.triangles).toBe(0);
		expect(first.some(({ id }) => id.includes('/clad/') || id.includes('/opening'))).toBe(false);
		expect(first.filter(({ id }) => id.startsWith('["grove",'))).not.toHaveLength(0);
		expect(first.some(({ id, visible }) => visible && id.endsWith('/occupied-silhouette'))).toBe(
			true
		);
		expect(assemblies.mock.calls.length + objects.mock.calls.length).toBe(0);
		expect(fullBuilds()).toHaveLength(0);

		let time = 0;
		const now = () => (time += 100); // One job per advance with this clock.
		const interrupted = town.createDetailPass(now);
		expect(interrupted.advance()).toBeUndefined();
		expect(fullBuilds()).toHaveLength(0);
		interrupted.confirmSilhouette();
		expect(interrupted.advance()).toBeUndefined();
		expect(fullBuilds()).toHaveLength(0);
		expect(interrupted.advance()).toBeUndefined();
		expect(fullBuilds()).toHaveLength(1);

		interrupted.cancel();
		expect(interrupted.advance()).toBeUndefined();
		expect(fullBuilds()).toHaveLength(1);

		const next = town.createDetailPass(now);
		expect(next.advance()).toBeUndefined();
		expect(fullBuilds()).toHaveLength(1);
		next.confirmSilhouette();
		let settled: ReturnType<typeof next.advance>;
		for (let frame = 0; frame < 100 && !settled; frame++) settled = next.advance();
		if (!settled) throw new Error('The town did not settle');
		const built = fullBuilds();
		expect(built.length).toBeGreaterThan(0);
		expect(built.length).toBeLessThanOrEqual(defaults.detailedHouseCap);
		expect(settled.figures.detailedHouses).toBeGreaterThan(0);
		expect(settled.figures.detailedHouses).toBeLessThanOrEqual(defaults.detailedHouseCap);
		expect(settled.figures.frameTriangles).toBeLessThanOrEqual(250_000);
		expect(new Set(built.map(([space]) => space.id)).size).toBe(built.length);
		expectSettlement(settled);
	} finally {
		objects.mockRestore();
		assemblies.mockRestore();
	}
}, 30_000);

function expectSettlement(town: NonNullable<ReturnType<DetailPass['advance']>>) {
	const byFocus = expectFocusBudgets(town);
	console.log('Town fill triangles by focus', byFocus);
	expect(town.figures.frameTriangles).toBe(Math.max(...Object.values(byFocus)));
	const draw = town.draw('town');
	const links = town.draw('paths').filter(({ visible }) => visible);
	expect(links.some(({ id }) => id.includes('/glazing/'))).toBe(true);
	for (const role of ['water', 'energy']) {
		expect(links.some(({ id }) => id.startsWith(JSON.stringify([role]).slice(0, -1)))).toBe(true);
	}
	expect(draw.some(({ id }) => id.startsWith('structure/'))).toBe(false);
	const ids = draw.map(({ id }) => id);
	expect(new Set(ids).size).toBe(ids.length);
	expect(town.figures.parks.greenBlocks).toBeGreaterThan(0);
	expect(town.figures.parks.shore).toBeGreaterThan(0);
	expect(town.figures.parks.gardens).toBeGreaterThan(0);
	expect(town.figures.triangles).toBeGreaterThan(0);
	const structure = town.draw('structure');
	expect(structure.some(({ id, visible }) => id.startsWith('structure/') && visible)).toBe(true);
	expect(draw.every(({ shape }, index) => shape === structure[index]?.shape)).toBe(true);

	const normal = draw.filter(({ useColor }) => useColor !== undefined);
	const focus = town.draw('houses').filter(({ useColor }) => useColor !== undefined);
	expect(new Set(focus.map(({ color }) => color))).toEqual(new Set(Object.values(houseUseColors)));
	expect(normal.some(({ color }) => color === '--stock-pencil' || color === '--stock-veil')).toBe(
		true
	);
	expect(
		normal.some(({ color, finish }) => color === '--model-acrylic' && finish === 'glass')
	).toBe(true);
	expect(draw.some(({ id, visible }) => visible && id.includes('/addition-frame/'))).toBe(true);
	expect(focus).toHaveLength(normal.length);
	for (const [index, body] of normal.entries()) {
		expect(focus[index].shape).toBe(body.shape);
		expect(body.preserveColor).toBeUndefined();
		expect(focus[index]).toMatchObject({
			color: body.useColor,
			preserveColor: true,
			hatch: undefined,
			occlude: undefined
		});
	}
	const pathHouses = town.draw('paths').filter(({ useColor }) => useColor !== undefined);
	expect(
		pathHouses.every(({ preserveColor, color }) => !preserveColor && color === '--paper')
	).toBe(true);
}

test('the grown Town stays within the fill budget in every focus', () => {
	const town = createTownReview(undefined, defaults.grownCitySizeM);
	expectFocusBudgets(town);
	let time = 0;
	const pass = town.createDetailPass(() => (time += 100));
	pass.confirmSilhouette();
	let settled: ReturnType<DetailPass['advance']>;
	for (let frame = 0; frame < 1000 && !settled; frame++) settled = pass.advance();
	if (!settled) throw new Error('The grown town did not settle');
	const byFocus = expectFocusBudgets(settled);
	console.log('Grown Town fill triangles by focus', byFocus);
	expect(settled.figures.frameTriangles).toBe(Math.max(...Object.values(byFocus)));
}, 90_000);

test('whole-block parks leave the named town study blocks available', () => {
	const town = townStage();
	const seed = 7; // This park rank selects a study block when the exclusion is absent.
	const studyIds = new Set(Object.values(town.blocks).map(({ id }) => id));
	const unrestricted = readCityParkMask(town.holdings, town.site, seed);
	expect(unrestricted.parkParcels.some(({ blockId }) => studyIds.has(blockId))).toBe(true);

	const parkPlan = createTownParks({ ...town, layout: { ...town.layout, seed } });
	const parkParcels = parkPlan.reservedPlantings.filter(({ kind }) => kind === 'parks');
	expect(parkParcels.length).toBeGreaterThan(0);
	expect(parkParcels.some(({ garden }) => studyIds.has(garden.blockId))).toBe(false);
});

test('the grown city occupies tall profile bands while low zones stay low', () => {
	const { town, sheet } = createTownStock(defaults.grownCitySizeM, townHouseSetup.seed);
	expect(new Set(sheet.placed.map(({ style }) => style.id)).size).toBeGreaterThan(1);
	const blocks = new Map(town.holdings.blocks.map((block) => [block.id, block]));
	const heights = sheet.placed.map(({ parcel, house, space }) => {
		const members =
			blocks.get(parcel.blockId)?.memberCellIds.map((id) => town.columns.get(id)) ?? [];
		const storeys = Math.max(...house.cells.map(({ toStorey }) => toStorey));
		const heightM = readStoreyElevation(space, storeys) - space.baseZ;
		return {
			kind: members[0]?.kind,
			levels: Math.min(...members.map((member) => member?.levels ?? 0)),
			storeys,
			heightM
		};
	});
	const peakLevel = Math.max(
		...heights.filter(({ kind }) => kind === 'center').map(({ levels }) => levels)
	);
	const peak = heights.filter(({ kind, levels }) => kind === 'center' && levels === peakLevel);
	const low = heights.filter(({ kind }) => kind === 'detached');
	expect(peak.length).toBeGreaterThan(0);
	expect(low.length).toBeGreaterThan(0);
	const lowMaxM = Math.max(...low.map(({ heightM }) => heightM));
	const peakMinM = Math.min(...peak.map(({ heightM }) => heightM));
	const peakMaxM = Math.max(...peak.map(({ heightM }) => heightM));
	expect(Math.max(...low.map(({ storeys }) => storeys))).toBeLessThanOrEqual(2);
	expect(peakMinM).toBeGreaterThan(lowMaxM * 3);
	expect(peakMaxM).toBeGreaterThan(32);
	console.log('Grown city occupied heights (m)', {
		peakMinM,
		peakMaxM,
		lowMaxM,
		peakCount: peak.length,
		lowCount: low.length
	});
}, 30_000);

test('City and Town resolve the same occupied, port and span addresses at seed 42', () => {
	const seed = 42;
	const selected = readCitySeed(seed);
	const site = createCitySite(undefined, { seed: selected });
	const layout = readCityGrid(site, citySiteParams.citySize.default, undefined, selected);
	const holdings = readCityParcels(site, layout);
	const columns = readCityColumns(layout.grid, readCityDistricts(site, layout, selected));
	const terrain = projectCityTerrain(site, layout.grid, layout.plan);
	const ground = [
		...terrain.drawables,
		...terrain.projectWetPlan(layout.selectedCrossings),
		...terrain.projectParcels(holdings)
	];
	const city = readCityStock(site, layout, holdings, columns, terrain, ground);
	const { town, stock } = createTownStock(layout.citySize, seed);
	const townSnapshot = readVerticalCity(
		town.site,
		town.layout,
		[...town.columns.values()],
		stock.readBuildings()
	);
	const ids = (snapshot: typeof townSnapshot) => ({
		buildings: snapshot.stock.map(({ owner }) => owner),
		ports: snapshot.stock.flatMap(({ ports }) => ports.map(({ id }) => id)),
		spans: snapshot.spans.map(({ id }) => id)
	});
	const snapshot = ids(townSnapshot);
	expect(snapshot.buildings.length).toBeGreaterThan(0);
	expect(snapshot.ports.length).toBeGreaterThan(0);
	expect(snapshot.spans.length).toBeGreaterThan(0);
	expect(ids(city.readSnapshot())).toEqual(snapshot);
	const details = city.readDetails();
	let result = details.next();
	while (!result.done) result = details.next();
	expect(result.value.links.length).toBeGreaterThan(0);
	expect(result.value.triangles).toBeLessThanOrEqual(250_000);
	expect(city.readDetails().next()).toEqual(result);
}, 45_000);
