import { expect, test } from 'bun:test';
import {
	cityPlanVariants,
	citySiteParams,
	createCitySite,
	readCityDistricts,
	readCityGrid,
	readCityParcelTier,
	readCityParcels,
	readDimensionedCityPlan
} from './index';

function expectMainLaneAtCrossings(
	{ crossings }: ReturnType<typeof readCityGrid>,
	{ lanes, mainLanes }: ReturnType<typeof readCityParcels>
) {
	const mainEdges = new Set(
		lanes.filter(({ hierarchy }) => hierarchy.includes('main')).map(({ edgeId }) => edgeId)
	);
	const missing = crossings.flatMap(({ id, heads }) =>
		heads.filter(
			({ nodeId }) =>
				!mainLanes.some(
					({ crossingId, headId, edges }) =>
						crossingId === id && headId === nodeId && mainEdges.has(edges[0]?.id)
				)
		)
	);
	expect(missing).toEqual([]);
}

test('reuses only carrier-issued parcel selections from the same site and revision', () => {
	let revision = 'first';
	const site = createCitySite(undefined, { terrainRevision: () => revision });
	const peer = createCitySite();
	const size = citySiteParams.citySize.min;
	const layout = readCityGrid(site, size);
	const first = readCityParcels(site, layout);
	expect(readCityParcels(site, layout)).toBe(first);
	expect(Object.isFrozen(first)).toBe(true);

	const copied = { ...layout.growth, rankedCellIds: [...layout.growth.rankedCellIds] };
	expect(readCityParcels(site, { ...layout, growth: copied })).toEqual(first);
	copied.rankedCellIds.length = 0;
	expect(readCityParcels(site, { ...layout, growth: copied }).parcels).toEqual([]);
	const peerHoldings = readCityParcels(peer, layout);
	expect(peerHoldings).toEqual(first);
	expect(peerHoldings).not.toBe(first);

	revision = 'second';
	const updated = readCityGrid(site, size);
	const second = readCityParcels(site, updated);
	expect(second).toEqual(first);
	expect(second).not.toBe(first);
	expect(readCityParcels(site, updated)).toBe(second);
}, 20_000);

test('routes active main lanes from every crossing head in the default town', () => {
	const site = createCitySite();
	const layout = readCityGrid(site, citySiteParams.citySize.default);
	expect(layout.crossings.length).toBeGreaterThan(1);
	expectMainLaneAtCrossings(layout, readCityParcels(site, layout));
}, 20_000);

test('publishes whole holdings through both density thresholds on all seven plan grids', () => {
	const seed = citySiteParams.seed.default;
	for (const grid of cityPlanVariants) {
		const site = createCitySite(undefined, { seed, relief: 0, runoff: 1 });
		const steps = [600, 1400, 1600, 3200, 3400, 7000].map((size) =>
			readCityGrid(site, size, grid, seed)
		);
		const districts = new Set(steps.map((layout) => readCityDistricts(site, layout).settlement));
		expect(districts).toEqual(new Set(['village', 'town', 'city']));
		expect(steps[0].crossings.length).toBeLessThan(steps[steps.length - 1].crossings.length);
		const plans = steps.map((layout) => readCityParcels(site, layout));
		for (const [index, smaller] of plans.slice(0, -1).entries()) {
			const larger = plans[index + 1];
			function check<T extends { id: string }>(before: readonly T[], after: readonly T[]) {
				const next = new Map(after.map((record) => [record.id, record]));
				expect(
					before.filter((record) => JSON.stringify(record) !== JSON.stringify(next.get(record.id)))
				).toEqual([]);
			}
			check(smaller.lanes, larger.lanes);
			check(smaller.blocks, larger.blocks);
			check(smaller.parcels, larger.parcels);
			check(smaller.portals, larger.portals);
			expect(smaller.mainLanes).toBe(larger.mainLanes);
		}
		for (const [index, layout] of steps.entries()) {
			const plan = plans[index];
			const nodes = new Set(plan.lanes.flatMap(({ nodeIds }) => nodeIds));
			const lanes = new Set(plan.lanes.map(({ id }) => id));
			expectMainLaneAtCrossings(layout, plan);
			expect(
				layout.crossings.flatMap(({ heads }) => heads).every(({ nodeId }) => nodes.has(nodeId))
			).toBe(true);
			expect(
				plan.portals.every(({ laneId, frontageM }) => lanes.has(laneId) && frontageM >= 3)
			).toBe(true);
			expect(plan.portals.length).toBe(plan.parcels.length);
		}
	}
}, 120_000);

test('scales planned frontage and depth linearly and area quadratically across height tiers', () => {
	const nominal = readCityParcelTier(4);
	const tall = readCityParcelTier(8);
	expect(nominal).toMatchObject({ widthM: [8, 14], depthM: [14, 22], areaM2: [120, 280] });
	expect(tall).toMatchObject({ widthM: [16, 28], depthM: [28, 44], areaM2: [480, 1120] });
	expect(readCityParcelTier(16, true)).toEqual(readCityParcelTier(2, true));
	expect(() => readCityParcelTier(-1)).toThrow(RangeError);
});

test('qualifies the same plan scope across growth and isolates failed profile requests from live holdings', () => {
	const site = createCitySite(undefined, { seed: 1 });
	const small = readCityGrid(site, 600, 'square', 1);
	const town = readCityGrid(site, 1800, 'square', 1);
	const historical = readCityParcels(site, town);
	const first = readDimensionedCityPlan(site, small);
	const expanded = readDimensionedCityPlan(site, town);
	const taller = readDimensionedCityPlan(site, town, { height: 85 });
	expect(first.scope).toBe(expanded.scope);
	expect(taller.scope).not.toBe(expanded.scope);
	expect(expanded.revision).toBe('city-plan/3');
	expect(expanded.coverage.qualified.count).toBeGreaterThan(0);
	expect(expanded.status).toBe('rejected');
	expect(readCityParcels(site, town)).toBe(historical);
}, 30_000);
