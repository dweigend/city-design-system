import { expect, test } from 'bun:test';
import { resolveInput } from '$lib/core/params';
import { createCityHouseStock } from '../../lib/world/house-site';
import { readDrawableTriangleCount } from '../../lib/scene/surface';
import { readCityColumns } from '../../lib/domain/city-volume';
import {
	cityElevation,
	cityFocusDefaults,
	cityFocusPreset,
	cityStudyInputs,
	createCityStudy,
	readCityStudyLayers,
	readCityStock,
	readCityStockWindow,
	readCitySubjectPoints,
	projectCityPlan,
	projectCityDistricts,
	projectCityTerrain
} from '../../lib/scene/city-volume-projection';
import {
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityscapeDistricts,
	readCityGrid,
	readCityParcels,
	readCitySeed,
	riverCityRecipe
} from '../../lib/world/city-site';
import { readCityFit, readCityStep, readCityStepFocus, readCitySubject } from './city';
import { parameters } from './parameter-reference';

test('chooses step-appropriate focus and recognizes the water-plan overlay', () => {
	const shares = { detached: 0.4, block: 0.4, center: 0.2 };
	const water = [{ id: 'water-plan' }];
	const overlays = [...water, { id: 'dry-plan' }];
	const offersLandscape = (drawables: typeof overlays) =>
		readCityStepFocus('01', shares, drawables).items.some(({ value }) => value === 'landscape');
	expect(offersLandscape(water)).toBe(true);
	expect(offersLandscape([])).toBe(false);
	expect(readCityStep(null)).toBe('03');
	expect(readCityStep('unknown')).toBe('03');
	expect(readCityStep('02')).toBe('02');
	expect(readCityStepFocus(readCityStep('01'), shares, overlays, 'lattice').active).toBe('plan');
	expect(readCityStepFocus('02', shares, overlays, 'lattice').active).toBe('all');
	expect(readCityStepFocus('03', shares, overlays, 'lattice').active).toBe('all');
	expect(readCityStepFocus('04', shares, overlays, 'lattice').active).toBe('lattice');
	expect(readCityStepFocus('03', shares, overlays, 'height').analysis).toBe('height');

	const withHoldings = [...overlays, { id: 'holding-outlines' }, { id: 'larger-holdings' }];
	const choices = (step: '01' | '02' | '03' | '04') =>
		readCityStepFocus(step, shares, withHoldings).items.map(({ value }) => value);
	const districts = ['center', 'block', 'detached'] as const;
	const ground = ['landscape', 'parcels', 'plan'] as const;
	expect(choices('01')).toEqual(['all', ...ground]);
	expect(choices('02')).toEqual(['all', ...districts, 'height', ...ground]);
	expect(choices('03')).toEqual(choices('02'));
	expect(choices('04')).toEqual(['all', 'districts', ...districts, 'lattice', 'height', ...ground]);
});

test('documents the public focus defaults for the study and plan', () => {
	const focus = parameters.find(({ name }) => name === 'focus');
	const study = cityFocusPreset.readFocusChoice(cityFocusDefaults.study).label;
	const plan = cityFocusPreset.readFocusChoice(cityFocusDefaults.plan).label;
	expect(focus?.default).toBe(`${study} (${plan} in Plan)`);
});

test.each([
	['organic', 0.5, 4000],
	['square', 0, 8000],
	['hex', 1, 800]
] as const)(
	'lightweight %s framing matches the district envelope',
	(grid, relief, size) => {
		const seed = 42;
		const city = createCitySite(undefined, { seed, relief });
		const plan = readCityGrid(city, size, grid, seed);
		const columns = readCityColumns(plan.grid, readCityDistricts(city, plan, seed));
		const { levelHeightM } = city.recipe ?? riverCityRecipe;
		const terrain = projectCityTerrain(city, plan.grid, plan.plan);
		const envelope = projectCityDistricts(
			columns,
			plan.datumZ,
			terrain,
			undefined,
			seed,
			undefined,
			levelHeightM
		);
		expect(columns.length).toBeGreaterThan(0);
		for (const view of ['iso', 'plan'] as const) {
			const full = readCitySubject(view, relief, envelope.points());
			const light = readCitySubject(
				view,
				relief,
				readCitySubjectPoints(columns, plan.datumZ, terrain, levelHeightM)
			);
			expect(light).toBeDefined();
			// The extreme vertices are identical. Interior wall levels cannot extend the frame.
			expect(light).toEqual(full);
		}
	},
	30_000
);

test('cityscape keeps the storey range, holding limits and merged plan overlays', () => {
	const committed = createCityStudy()(
		resolveInput(cityStudyInputs, { seed: 42, parcels: 24, storeys: 120, complexity: 0.57 })
	);

	expect(committed.holdings.parcels.length).toBeGreaterThanOrEqual(10);
	expect(committed.holdings.parcels.length).toBeLessThanOrEqual(24);
	expect(committed.districts.peakStoreys).toBe(120);
	expect(Math.min(...committed.columns.map(({ levels }) => levels))).toBeLessThanOrEqual(2);
	const oneStorey = readCityscapeDistricts(committed.city, committed.plan, { storeys: 1 });
	for (const { id } of committed.plan.grid.cells) expect(oneStorey.cell(id).levels).toBe(1);
	const occupiedStoreys = (columns: typeof committed.columns) =>
		createCityHouseStock(
			committed.city,
			committed.plan,
			committed.holdings,
			new Map(columns.map((column) => [column.planCellId, column]))
		)
			.readBuildings()
			.map(({ house }) => house.storeys);
	const occupied = occupiedStoreys(committed.columns);
	expect(Math.max(...occupied)).toBeGreaterThanOrEqual(100);
	expect(Math.min(...occupied)).toBeLessThanOrEqual(2);
	expect(new Set(occupiedStoreys(readCityColumns(committed.plan.grid, oneStorey)))).toEqual(
		new Set([1])
	);
	expect(committed.holdings.mergedUnits.length).toBeGreaterThan(0);
	const { terrain, plan, holdings } = committed;
	const { planLines, parcelDrawables } = projectCityPlan(terrain, plan.selectedCrossings, holdings);
	const unmergedPlanLines = terrain.projectWetPlan(plan.selectedCrossings);
	const linePoints = (drawables: typeof planLines) =>
		drawables.reduce(
			(sum, drawable) =>
				sum +
				(drawable.strokeSegments?.length ??
					(drawable.shape.kind === 'mesh' ? drawable.shape.positions.length : 0)),
			0
		);
	expect(linePoints(planLines)).toBeLessThan(linePoints(unmergedPlanLines));
	expect(parcelDrawables.length).toBeGreaterThan(0);
}, 30_000);

test('fits the city with relief-dependent fill and preserves explicit navigation', () => {
	const subject = readCitySubject('iso', 0.5, [
		[0, 0, 0],
		[1, 2, 3]
	]);
	const fit = (width: number | undefined) => readCityFit(0.5, subject, width, [4, -5]);
	expect(fit(undefined).width).toBeUndefined();
	expect(fit(0).width).toBeUndefined();
	expect(fit(-1).width).toBe(120);
	expect(fit(500).width).toBe(500);
	expect(fit(500).fill).toBe(0.92 - 0.2 * 0.5);
	expect(fit(500).offset).toEqual([4, -5]);
	expect(fit(500).subject).toBeDefined();
	expect(fit(500).elevationAtWidth?.(500)).toBe(cityElevation(0.5, 500));
});

test('empty seed queries use the shared default and an explicit zero stays zero', () => {
	for (const query of ['', '?seed=', '?seed=%20%09']) {
		expect(readCitySeed(new URLSearchParams(query).get('seed'))).toBe(1201);
	}
	expect(readCitySeed('0')).toBe(0);
});

test.each([6800, citySiteParams.citySize.max])(
	'City at %i m keeps exact holdings and fills within budget',
	(citySize) => {
		const seed = 42;
		const site = createCitySite(undefined, { seed });
		const layout = readCityGrid(site, citySize, undefined, seed);
		const holdings = readCityParcels(site, layout);
		const columns = readCityColumns(layout.grid, readCityDistricts(site, layout, seed));
		const { blocks, coarse } = readCityStockWindow(holdings, columns);
		const study = new Set(blocks.map(({ id }) => id));
		const exact = holdings.parcels.filter(({ blockId }) => study.has(blockId));
		expect(exact.length).toBeGreaterThan(0);
		expect(exact.length).toBeLessThanOrEqual(256);
		expect(coarse.length).toBeGreaterThan(0);
		const terrain = projectCityTerrain(site, layout.grid, layout.plan);
		const { planLines, parcelDrawables } = projectCityPlan(
			terrain,
			layout.selectedCrossings,
			holdings
		);
		const ground = [...terrain.drawables, ...planLines, ...parcelDrawables];
		const stock = readCityStock(site, layout, holdings, columns, terrain, ground);
		expect(stock.visible.size).toBeGreaterThan(0);
		expect(stock.visible.size).toBeLessThanOrEqual(256);
		const firstFrame = [...ground, ...stock.drawables.filter(({ role }) => role === 'body')];
		const triangles = readDrawableTriangleCount(firstFrame);
		console.log('City fill triangles', { citySize, seed, triangles });
		expect(triangles).toBeLessThanOrEqual(250_000);

		expect(coarse.length + new Set(blocks.flatMap(({ memberCellIds }) => memberCellIds)).size).toBe(
			columns.length
		);
	},
	30_000
);

test('city presentation restores body metadata and rejects misplaced layers', () => {
	const city = {
		groundCount: 1,
		envelopeCount: 1,
		memberCount: 1,
		shares: { detached: 0, block: 0, center: 1 },
		relief: 0,
		maxProfileScale: 1,
		peak: 14,
		levelHeightM: 3.5,
		storeysPerLevel: 1
	};
	const ground = { id: 'ground' };
	const cityBody = { kind: 'center', role: 'body', levels: 4, drawn: false } as const;
	const body = { id: 'tower', cityBody };
	const member = { id: 'lattice' };
	const link = { id: 'bridge' };
	const layers = readCityStudyLayers(city, [ground, body, member, link]);
	expect(layers.terrain).toEqual([ground]);
	expect(layers.envelope).toEqual([{ id: 'tower', ...cityBody }]);
	expect(layers.members).toEqual([member]);
	expect(layers.connections).toEqual([link]);
	expect(() => readCityStudyLayers(city, [ground, member, body, link])).toThrow(RangeError);
	expect(() => readCityStudyLayers(city, [ground, body])).toThrow(RangeError);
});
