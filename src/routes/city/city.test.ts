import { expect, mock, test } from 'bun:test';
import { readCityStock } from './stock';
import { createCityHouseStock } from '../../lib/world/house-site';
import { readDrawableTriangleCount } from '../../lib/scene/surface';
import { get, derived } from 'svelte/store';
import { cityVolumeParams, createCityLattice, readCityColumns } from '../../lib/domain/city-volume';
import {
	cityElevation,
	readCityStockWindow,
	projectCityDistricts,
	projectCityTerrain
} from '../../lib/scene/city-volume-projection';
import {
	citySiteParams,
	cityParcelBudget,
	cityscapeRecipe,
	createCitySite,
	readCityDistricts,
	readCityscapeDistricts,
	readCityGrid,
	readCityParcels,
	readCitySeed,
	riverCityRecipe,
	type CitySite
} from '../../lib/world/city-site';
import {
	createCitySlider,
	readCityFit,
	readCityPlanDrawables,
	readCityStep,
	readCityStepDrawables,
	readCityStepFocus,
	readCitySubject,
	readCitySubjectPoints
} from './city';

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

test('projects districts and lattice only on the steps that display them', () => {
	const projectDistricts = mock(() => []);
	const projectLattice = mock(() => []);
	readCityStepDrawables('01', projectDistricts, projectLattice);
	expect(projectDistricts).not.toHaveBeenCalled();
	expect(projectLattice).not.toHaveBeenCalled();
	readCityStepDrawables('02', projectDistricts, projectLattice);
	expect(projectDistricts).toHaveBeenCalledTimes(1);
	expect(projectLattice).not.toHaveBeenCalled();
	readCityStepDrawables('03', projectDistricts, projectLattice);
	expect(projectDistricts).toHaveBeenCalledTimes(2);
	expect(projectLattice).not.toHaveBeenCalled();
	readCityStepDrawables('04', projectDistricts, projectLattice);
	expect(projectLattice).toHaveBeenCalledTimes(1);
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

test('city slider drafts generate once on commit and match direct query inputs', () => {
	const seed = 42;
	const city = createCitySite(undefined, { seed, recipe: cityscapeRecipe });
	const sizeParam = cityParcelBudget;
	const { storeys: storeyParam, complexity: complexityParam } = cityVolumeParams;
	const size = createCitySlider(sizeParam, 12);
	const storeys = createCitySlider(storeyParam, 21);
	const complexity = createCitySlider(complexityParam, 0);

	const readGeometry = (site: CitySite, limit: number, storeys: number, complexity: number) => {
		const plan = readCityGrid(site, citySiteParams.citySize.default, 'organic', seed, limit);
		const districts = readCityscapeDistricts(site, plan, { storeys, complexity });
		const columns = readCityColumns(plan.grid, districts, storeyParam.max);
		const holdings = readCityParcels(site, plan);
		const lattice = createCityLattice(columns, plan.datumZ, 'braced', {
			...site.recipe,
			maxLevels: storeyParam.max
		});
		return { site, plan, districts, columns, holdings, lattice };
	};
	const generated: ReturnType<typeof readGeometry>[] = [];
	const stop = derived([size, storeys, complexity], ([size, storeys, complexity]) =>
		readGeometry(city, size, storeys, complexity)
	).subscribe((geometry) => generated.push(geometry));

	try {
		for (const [control, ticks, value] of [
			[size, [16, 20, 24], 24],
			[storeys, [35, 75, 120], 120],
			[complexity, [0.17, 0.33, 0.57], 0.57]
		] as const) {
			const before = generated.length;
			for (const tick of ticks) {
				control.draft.set(tick);
				expect(get(control.draft)).toBe(tick);
				expect(generated).toHaveLength(before);
			}
			control.commit(value);
			expect(generated).toHaveLength(before + 1);
			control.commit(value);
			expect(generated).toHaveLength(before + 1);
		}
	} finally {
		stop();
	}

	const readOutput = ({
		site,
		plan,
		districts,
		columns,
		holdings,
		lattice
	}: ReturnType<typeof readGeometry>) => {
		const terrain = projectCityTerrain(site, plan.grid, plan.plan);
		const { planLines, parcelDrawables } = readCityPlanDrawables(
			terrain,
			plan.selectedCrossings,
			holdings
		);
		const overlays = [...planLines, ...parcelDrawables];
		const focus = (['01', '02', '03'] as const).map((step) =>
			readCityStepFocus(step, districts.shares, overlays)
		);
		return {
			gridCells: plan.grid.cells,
			planCells: plan.plan.cells,
			districts,
			columns,
			lattice,
			mergedUnits: holdings.mergedUnits,
			planLines,
			parcelDrawables,
			focus: focus.map(({ active, items }) => ({ active, items })),
			measurements: {
				area: plan.areaKm2,
				cellCount: plan.plan.cells.length,
				peak: districts.peakHeight
			}
		};
	};

	const committed = generated[generated.length - 1];
	expect(committed.holdings.parcels.length).toBeGreaterThanOrEqual(10);
	expect(committed.holdings.parcels.length).toBeLessThanOrEqual(24);
	expect(committed.districts.peakStoreys).toBe(120);
	expect(Math.min(...committed.columns.map(({ levels }) => levels))).toBeLessThanOrEqual(2);
	const oneStorey = readCityscapeDistricts(city, committed.plan, { storeys: 1 });
	for (const { id } of committed.plan.grid.cells) expect(oneStorey.cell(id).levels).toBe(1);
	const occupiedStoreys = (columns: typeof committed.columns) =>
		createCityHouseStock(
			city,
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
	const committedOutput = readOutput(committed);
	const unmergedPlanLines = projectCityTerrain(
		committed.site,
		committed.plan.grid,
		committed.plan.plan
	).projectWetPlan(committed.plan.selectedCrossings);
	const linePoints = (drawables: typeof committedOutput.planLines) =>
		drawables.reduce(
			(sum, drawable) =>
				sum +
				(drawable.strokeSegments?.length ??
					(drawable.shape.kind === 'mesh' ? drawable.shape.positions.length : 0)),
			0
		);
	expect(linePoints(committedOutput.planLines)).toBeLessThan(linePoints(unmergedPlanLines));
	expect(committedOutput.parcelDrawables.length).toBeGreaterThan(0);
	const query = readGeometry(
		createCitySite(undefined, { seed, recipe: cityscapeRecipe }),
		get(createCitySlider(sizeParam, 24)),
		get(createCitySlider(storeyParam, 120)),
		get(createCitySlider(complexityParam, 0.57))
	);
	expect(JSON.stringify(committedOutput)).toBe(JSON.stringify(readOutput(query)));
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
		const { planLines, parcelDrawables } = readCityPlanDrawables(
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
