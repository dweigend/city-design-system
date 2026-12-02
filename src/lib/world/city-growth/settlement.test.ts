import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import { Random } from '../../core/random';
import { districtLevels, maximumLevelStep } from '../../domain/city-volume';
import { createCitySite } from '../city-site';
import { prepareGrowth, type HoldingCandidate } from './carrier';
import { defaultCityGrowthRecipe } from './index';
import { createSettlement } from './settlement';
import { readAllowedStoreys } from './skyline';
import type { CityGrowthEvent } from './types';

const seed = 1201;
const recipe = {
	...defaultCityGrowthRecipe,
	planFamily: 'square',
	minimumFoundingHoldings: 2,
	initialStoreys: 2,
	seedVariationWeight: 0,
	development: {}
} as const;

function fixture() {
	const flat = createCitySite(() => ({ height: 7, waterKind: null, waterClearance: Infinity }));
	const carrier = prepareGrowth(flat, recipe, seed);
	const byBlock = new Map(
		[...carrier.holdingsByLane.values()]
			.flat()
			.map((candidate) => [candidate.parcel.blockId, candidate])
	);
	const byLane = new Map(
		[...byBlock.values()].map((candidate) => [candidate.portal.laneId, candidate])
	);
	const candidates = [...byLane.values()];
	return { ...carrier, candidates, readBurgage: () => undefined };
}

function connect(carrier: ReturnType<typeof fixture>, clusters: readonly HoldingCandidate[][]) {
	carrier.holdingsByLane.clear();
	carrier.accessByLane.clear();
	for (const cluster of clusters) {
		for (const candidate of cluster) {
			const laneId = candidate.portal.laneId;
			carrier.holdingsByLane.set(laneId, [candidate]);
			carrier.accessByLane.set(
				laneId,
				cluster.map(({ portal }) => {
					const lane = required(carrier.lanesById.get(portal.laneId), 'fixture lane');
					return {
						laneId: lane.id,
						path: laneId === lane.id ? [] : [lane],
						lengthM: laneId === lane.id ? 0 : lane.lengthM
					};
				})
			);
		}
	}
}

function settle(carrier: ReturnType<typeof fixture>) {
	const events: CityGrowthEvent[] = [];
	createSettlement(carrier, recipe, Random.create({ seed }), events).found();
	return events.map((event) => {
		if (event.kind !== 'holding-settled') throw new Error('Expected a founding holding');
		return event;
	});
}

test('founding skips steep ground and discards a cluster without enough complete bands', () => {
	const carrier = fixture();
	const [steep, stranded, otherSteep, a, b] = carrier.candidates;
	const aboveRoof = (candidate: HoldingCandidate, siteScore: number) => ({
		...candidate,
		siteScore,
		ground: { ...candidate.ground, highest: candidate.ground.lowest + 100 }
	});
	connect(carrier, [
		[aboveRoof(steep, 10), { ...stranded, siteScore: 8 }, aboveRoof(otherSteep, 6)],
		[a, b]
	]);
	expect(
		settle(carrier)
			.map(({ holding }) => holding.id)
			.sort()
	).toEqual([a.parcel.id, b.parcel.id].sort());
});

test('the detached window obeys an occupied neighbor roof cap on stepped terrain', () => {
	const carrier = fixture();
	const [a, b, fallback] = carrier.candidates;
	const rise = (maximumLevelStep + 1) * carrier.vertical.levelHeightM;
	for (const id of b.memberCellIds) {
		const column = required(carrier.columns.get(id), 'stepped column');
		carrier.columns.set(id, {
			...column,
			corners: column.corners.map((corner) => {
				const [x, y, z] = corner.position;
				return { ...corner, position: [x, y, z + rise] as const };
			}) as typeof column.corners
		});
	}
	carrier.neighborsByCell.clear();
	carrier.neighborsByCell.set(b.memberCellIds[0], [a.memberCellIds[0]]);
	const raised = {
		...b,
		siteScore: 5,
		ground: { ...b.ground, lowest: b.ground.lowest + rise, highest: b.ground.highest + rise }
	};
	const detached = readAllowedStoreys(
		carrier,
		raised,
		raised.ground.highest,
		() => districtLevels.detached
	);
	expect(detached.end - detached.first).toBe(recipe.initialStoreys);
	connect(carrier, [[{ ...a, siteScore: 10 }, raised, fallback]]);
	expect(settle(carrier).map(({ holding }) => holding.id)).toEqual([
		a.parcel.id,
		fallback.parcel.id
	]);
});

test('one expansion checks a rejected parcel once while filling later slots', () => {
	const carrier = fixture();
	const [a, b, steep, c, d] = carrier.candidates;
	connect(carrier, [
		[
			{ ...a, siteScore: 10 },
			{ ...b, siteScore: 8 },
			{
				...steep,
				siteScore: 6,
				ground: { ...steep.ground, highest: steep.ground.lowest + 100 }
			},
			c,
			d
		]
	]);
	const events: CityGrowthEvent[] = [];
	let checks = 0;
	const settlement = createSettlement(
		{
			...carrier,
			readBurgage(id) {
				if (id === steep.parcel.id) checks++;
				return undefined;
			}
		},
		recipe,
		Random.create({ seed }),
		events
	);
	settlement.found();
	expect(events).toHaveLength(2);
	expect(checks).toBe(0);
	expect(settlement.expand(recipe.startYear + 1)).toBe(2);
	expect(checks).toBe(1);
});
