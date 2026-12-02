import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import type { Random } from '../../core/random';
import { createBuilding, type Construction } from './building';
import type { GrowthCarrier, HoldingCandidate } from './carrier';
import { createWing, readBurgageGround } from './construction';
import { createStock } from './history';
import { developmentDefaults, readEra } from './recipe';
import { selectStockChange } from './stock';
import { readInitialStoreyWindow } from './skyline';
import { createPublicWorks } from './public-works';
import { readPendingAccess, type LaneAccess } from './lanes';
import type {
	CityGrowthBuilding,
	CityGrowthEvent,
	CityGrowthRecipe,
	CityStockChange,
	HoldingSettled
} from './types';

function reachableSizes(carrier: GrowthCarrier) {
	const sizes = new Map<string, number>();
	for (const first of carrier.holdingsByLane.keys()) {
		if (sizes.has(first)) continue;
		const reached = new Set([first]);
		let count = 0;
		for (const laneId of reached) {
			count += carrier.holdingsByLane.get(laneId)?.length ?? 0;
			for (const access of carrier.accessByLane.get(laneId) ?? []) reached.add(access.laneId);
		}
		for (const id of reached) sizes.set(id, count);
	}
	return sizes;
}

function readBest(
	proposals: Iterable<LaneAccess>,
	carrier: GrowthCarrier,
	recipe: CityGrowthRecipe,
	random: Random,
	scoreLane: (access: LaneAccess) => number,
	isAvailable: (id: string) => boolean
) {
	let best: { candidate: HoldingCandidate; access: LaneAccess; score: number } | undefined;
	for (const access of proposals) {
		const laneScore = scoreLane(access);
		for (const candidate of carrier.holdingsByLane.get(access.laneId) ?? []) {
			const { id } = candidate.parcel;
			if (!isAvailable(id)) continue;
			const score =
				candidate.siteScore + laneScore + recipe.seedVariationWeight * random.derive(id).number();
			if (!best || score > best.score || (score === best.score && id < best.candidate.parcel.id))
				best = { candidate, access, score };
		}
	}
	return best;
}

function createFrontier(carrier: GrowthCarrier) {
	const settledIds = new Set<string>();
	const lanes = new Set<string>();
	const access = new Map<string, LaneAccess>();
	return {
		settledIds,
		lanes,
		access,
		add(event: CityGrowthEvent) {
			if ('holding' in event) settledIds.add(event.holding.id);
			if (!('lanes' in event)) return;
			for (const { id } of event.lanes) {
				lanes.add(id);
				for (const proposal of carrier.accessByLane.get(id) ?? []) {
					const previous = access.get(proposal.laneId);
					if (!previous || proposal.lengthM < previous.lengthM)
						access.set(proposal.laneId, proposal);
				}
			}
		}
	};
}

function createSettlementState(carrier: GrowthCarrier, events: readonly CityGrowthEvent[]) {
	const frontier = createFrontier(carrier);
	const stock = createStock();
	function add(event: CityGrowthEvent) {
		frontier.add(event);
		stock.add(event);
	}
	for (const event of events) add(event);
	return { frontier, stock, add };
}

function createEvent(
	carrier: GrowthCarrier,
	recipe: CityGrowthRecipe,
	{ candidate, access }: NonNullable<ReturnType<typeof readBest>>,
	year: number,
	sequence: number,
	reason: HoldingSettled['reason'],
	random: Random,
	first: number,
	storeys: number,
	center?: { id: string; use: HoldingSettled['building']['use'] }
): HoldingSettled {
	const { parcel, portal, memberCellIds, ground } = candidate;
	const burgage = carrier.readBurgage(parcel.id);
	const holding = Object.freeze({
		...parcel,
		portal,
		memberCellIds,
		builtYear: year,
		protected: recipe.protectedHoldingIds?.includes(parcel.id) ?? false,
		...(center && { centerId: center.id }),
		...(burgage && { courtAccess: burgage.courtAccess })
	});
	const buildingId = encodeKey(['building', parcel.id]);
	const construction: Construction = {
		builtYear: year,
		era: readEra(recipe, year),
		seed: random.derive(buildingId).seed,
		use: center?.use ?? 'housing'
	};
	const parts =
		burgage &&
		createWing(buildingId, burgage, burgage.frontId, carrier.planes, first, storeys, construction);
	return Object.freeze({
		kind: 'holding-settled',
		year,
		sequence,
		reason,
		holding,
		lanes: Object.freeze(access.path.map((lane) => Object.freeze({ ...lane, builtYear: year }))),
		building: createBuilding(
			buildingId,
			holding.id,
			ground,
			first,
			storeys,
			carrier.planes,
			construction,
			parts?.length ? parts : undefined
		)
	});
}

export function createSettlement(
	carrier: GrowthCarrier,
	recipe: CityGrowthRecipe,
	random: Random,
	events: CityGrowthEvent[]
) {
	const state = createSettlementState(carrier, events);
	const { frontier, stock } = state;
	const works =
		recipe.development && createPublicWorks(carrier, recipe, frontier, random, events, commit);
	function commit(event: CityGrowthEvent) {
		events.push(event);
		state.add(event);
		works?.add(event);
	}
	function build(
		stock: ReturnType<typeof createStock>,
		site: NonNullable<ReturnType<typeof readBest>>,
		year: number,
		sequence: number,
		reason: HoldingSettled['reason'],
		centerId?: string
	) {
		const { parcel, ground } = site.candidate;
		const burgage = carrier.readBurgage(parcel.id);
		const groundZ = burgage ? readBurgageGround(burgage) : ground.highest;
		let window: { first: number; end: number };
		if (recipe.development) {
			window = readInitialStoreyWindow(
				carrier,
				stock,
				site.candidate,
				groundZ,
				recipe.initialStoreys
			);
		} else {
			const first = carrier.planes.indexAtOrAbove(groundZ);
			window = { first: Math.max(first, burgage?.placed.space.datumIndex ?? first), end: Infinity };
		}
		const storeys = Math.min(recipe.initialStoreys, window.end - window.first);
		if (storeys <= 0) return;
		const programs = new Set<CityGrowthBuilding['use']>();
		if (centerId) {
			for (const [id, { use }] of stock.buildings)
				if (stock.holdings.get(id)?.centerId === centerId) programs.add(use);
		}
		let use: CityGrowthBuilding['use'] = 'housing';
		if (!programs.has('workshop')) use = 'workshop';
		else if (!programs.has('public')) use = 'public';
		const center = centerId ? { id: centerId, use } : undefined;
		return createEvent(
			carrier,
			recipe,
			site,
			year,
			sequence,
			reason,
			random,
			window.first,
			storeys,
			center
		);
	}
	function settle(
		{ frontier, stock }: ReturnType<typeof createSettlementState>,
		rejected: Set<string>,
		year: number,
		sequence: number,
		reason: HoldingSettled['reason'],
		ordinal = sequence,
		catchment?: ReadonlySet<string>,
		centerId?: string
	) {
		const randomHolding = random.derive(JSON.stringify([reason, year, ordinal]));
		const access = Array.from(frontier.access.values(), (access) =>
			readPendingAccess(access, frontier.lanes)
		);
		for (;;) {
			const site = readBest(
				access,
				carrier,
				recipe,
				randomHolding,
				({ lengthM }) => recipe.laneAccessWeight / (1 + lengthM / recipe.accessDistanceScaleM),
				(id) =>
					!rejected.has(id) && !frontier.settledIds.has(id) && (!catchment || catchment.has(id))
			);
			if (!site) return;
			const center =
				centerId ??
				[...(works?.centers ?? [])].find(([, ids]) => ids.has(site.candidate.parcel.id))?.[0];
			const event = build(stock, site, year, sequence, reason, center);
			if (event) return event;
			rejected.add(site.candidate.parcel.id);
		}
	}
	function foundCluster(founder: NonNullable<ReturnType<typeof readBest>>) {
		const year = recipe.startYear;
		const first = /* Exact arithmetic: sequence starts at zero each year. */ 0;
		const firstEvent = build(stock, founder, year, first, 'founding');
		if (!firstEvent) return;
		const draft = createSettlementState(carrier, events);
		const cluster = [firstEvent];
		draft.add(firstEvent);
		const rejected = new Set<string>();
		for (let sequence = 1; sequence < recipe.minimumFoundingHoldings; sequence++) {
			const event = settle(draft, rejected, year, sequence, 'founding');
			if (!event) return;
			draft.add(event);
			cluster.push(event);
		}
		return cluster;
	}
	function openPublicWorks(year: number) {
		const schedule = recipe.development;
		const available = recipe.maximumActiveHoldings - stock.holdings.size;
		const first = /* Exact arithmetic: the yearly sequence begins at zero. */ 0;
		if (!works || !schedule || recipe.holdingsPerStep === 0 || available === 0) return first;
		let sequence = first;
		if (year >= (schedule.crossingFromYear ?? developmentDefaults.crossingFromYear))
			sequence = works.bridge(year, sequence, available > 1);
		if (year >= (schedule.railFromYear ?? developmentDefaults.railFromYear))
			sequence = works.rail(year, sequence);
		return sequence;
	}
	return {
		found() {
			const sizes = reachableSizes(carrier);
			const possible = [...sizes].flatMap(([laneId, size]) => {
				if (size < recipe.minimumFoundingHoldings) return [];
				const lane = required(carrier.lanesById.get(laneId), 'founding lane');
				return [{ laneId, path: [lane], lengthM: lane.lengthM }];
			});
			const rejected = new Set<string>();
			const randomFounder = random.derive('founder');
			const scoreLane = ({ laneId }: LaneAccess) => {
				const count = (carrier.accessByLane.get(laneId) ?? []).reduce(
					(sum, { laneId: nearby }) => sum + (carrier.holdingsByLane.get(nearby)?.length ?? 0),
					0
				);
				return (recipe.neighborWeight * count) / (count + recipe.minimumFoundingHoldings);
			};
			for (;;) {
				const founder = readBest(
					possible,
					carrier,
					recipe,
					randomFounder,
					scoreLane,
					(id) => !rejected.has(id) && !frontier.settledIds.has(id)
				);
				if (!founder) return;
				const cluster = foundCluster(founder);
				if (cluster) {
					for (const event of cluster) commit(event);
					return;
				}
				rejected.add(founder.candidate.parcel.id);
			}
		},
		expand(year: number) {
			const first = openPublicWorks(year);
			let sequence = first;
			const capacity = Math.min(
				recipe.holdingsPerStep,
				recipe.maximumActiveHoldings - stock.holdings.size
			);
			const limit = sequence + capacity;
			const rejected = new Set<string>();
			function fill(catchment?: ReadonlySet<string>, centerId?: string) {
				const event = settle(
					state,
					rejected,
					year,
					sequence,
					'expansion',
					sequence - first,
					catchment,
					centerId
				);
				if (!event) return false;
				commit(event);
				sequence++;
				return true;
			}
			const newBank = works?.readNewBank(year);
			if (sequence < limit && newBank) fill(newBank);
			for (const [id, catchment] of works?.centers ?? []) {
				if (sequence === limit) break;
				fill(catchment, id);
			}
			while (sequence < limit) if (!fill()) break;
			return sequence;
		},
		change(change: CityStockChange, sequence: number, changeIndex: number) {
			const { year, kind } = change;
			const event = selectStockChange(
				carrier,
				stock,
				recipe,
				change,
				{ year, sequence },
				random.derive(encodeKey(['stock', year, changeIndex, kind]))
			);
			if (event) commit(event);
			return event !== undefined;
		}
	};
}
