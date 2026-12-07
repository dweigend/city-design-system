import type { Vec2 } from '../../core/geometry';
import type { MovementNode } from '../../domain/movement-network';
import type { Parcel, ParcelLane, ParcelPortal } from '../../domain/parcels';
import { createPolygonIndex } from '../../core/polygon-index';
import type { CitySite } from '../city-site';
import { connectLane } from './lane-links';
import type { Link } from './links';

export type CityMovementBounds = Readonly<{ min: Vec2; max: Vec2 }>;

type LaneInput = Readonly<{
	lane: ParcelLane;
	from: MovementNode;
	to: MovementNode;
	portals: readonly ParcelPortal[];
}>;

type LaneOutput = {
	nodes: Map<string, MovementNode>;
	portalNodeIds: Map<string, string>;
	links: Link[];
};

type LaneEntry = {
	input: LaneInput;
	output: LaneOutput;
	frontage: CityMovementBounds | undefined;
	terrain: CityMovementBounds | undefined;
};

export type LaneCache = {
	lanesById: ReadonlyMap<string, LaneEntry>;
	parcels: readonly Parcel[];
	linearToleranceM: number;
	sampleGround: CitySite['sampleGround'];
	revisionKey: string | undefined;
};

type FrontageClearance = (a: Vec2, b: Vec2) => boolean;
const overlaps = () => true;

function terrainOutlines(bounds: readonly CityMovementBounds[] = []) {
	return bounds.map(({ min, max }) => {
		if (
			!min.every(Number.isFinite) ||
			!max.every(Number.isFinite) ||
			min[0] > max[0] ||
			min[1] > max[1]
		)
			throw new RangeError('Invalid movement terrain bounds');
		return [min, [min[0], max[1]] as Vec2, max];
	});
}

function sameValues<T>(
	a: readonly T[],
	b: readonly T[],
	equal: (a: T, b: T) => boolean = Object.is
) {
	return a === b || (a.length === b.length && a.every((value, i) => equal(value, b[i])));
}

function sameApproach(a: ParcelPortal['approach'], b: ParcelPortal['approach']) {
	return (
		a === b ||
		(a !== undefined &&
			b !== undefined &&
			a.tapId === b.tapId &&
			sameValues(a.tap, b.tap) &&
			sameValues(a.points, b.points, sameValues<number>))
	);
}

function sameLane(a: LaneInput, b: LaneInput) {
	return (
		a.from.id === b.from.id &&
		a.to.id === b.to.id &&
		sameValues(a.from.position, b.from.position) &&
		sameValues(a.to.position, b.to.position) &&
		(a.lane === b.lane ||
			(Object.is(a.lane.widthM, b.lane.widthM) &&
				a.lane.surface === b.lane.surface &&
				sameValues(a.lane.hierarchy, b.lane.hierarchy) &&
				sameValues(a.lane.points, b.lane.points, sameValues<number>))) &&
		sameValues(
			a.portals,
			b.portals,
			(p, q) =>
				p.id === q.id &&
				sameValues(p.points, q.points, sameValues<number>) &&
				sameApproach(p.approach, q.approach)
		)
	);
}

function changedOutlines(previous: readonly Parcel[], parcels: readonly Parcel[]) {
	if (previous === parcels) return [];
	const outlineById = new Map(previous.map(({ id, outline }) => [id, outline]));
	const changed: (readonly Vec2[])[] = [];
	for (const { id, outline } of parcels) {
		const before = outlineById.get(id);
		outlineById.delete(id);
		if (before && sameValues(before, outline, sameValues<number>)) continue;
		if (before) changed.push(before);
		changed.push(outline);
	}
	for (const outline of outlineById.values()) changed.push(outline);
	return changed;
}

function changeIndex(outlines: readonly (readonly Vec2[])[]) {
	if (!outlines.length) return undefined;
	return createPolygonIndex(outlines.map((outline, index) => ({ id: String(index), outline })));
}

function boundsCollector() {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	return {
		add(x: number, y: number) {
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
		},
		read(): CityMovementBounds | undefined {
			if (minX <= maxX) return { min: [minX, minY], max: [maxX, maxY] };
		}
	};
}

function createLaneEntry(
	site: CitySite,
	input: LaneInput,
	clear: FrontageClearance,
	linearToleranceM: number
): LaneEntry {
	const frontage = boundsCollector();
	const terrain = boundsCollector();
	const { lane, from, to, portals } = input;
	const output: LaneOutput = { nodes: new Map(), portalNodeIds: new Map(), links: [] };
	connectLane(
		{
			...site,
			sampleGround(x, y) {
				terrain.add(x, y);
				return site.sampleGround(x, y);
			}
		},
		lane,
		from,
		to,
		portals,
		output.nodes,
		output.portalNodeIds,
		(a, b) => {
			frontage.add(a[0], a[1]);
			frontage.add(b[0], b[1]);
			return clear(a, b);
		},
		output.links,
		linearToleranceM
	);
	return { input, output, frontage: frontage.read(), terrain: terrain.read() };
}

function touches(index: ReturnType<typeof changeIndex>, bounds: CityMovementBounds | undefined) {
	return bounds && index?.someCandidate([bounds.min, bounds.max], overlaps);
}

export function createLaneCache(
	site: CitySite,
	parcels: readonly Parcel[],
	linearToleranceM: number,
	revisionKey: string | undefined,
	previous?: LaneCache,
	terrainBounds?: readonly CityMovementBounds[]
) {
	const terrainChanged =
		previous?.sampleGround !== site.sampleGround || previous?.revisionKey !== revisionKey;
	const reusable =
		previous &&
		previous.linearToleranceM === linearToleranceM &&
		(!terrainChanged || terrainBounds?.length)
			? previous
			: undefined;
	const parcelChanges = reusable && changeIndex(changedOutlines(reusable.parcels, parcels));
	const terrainChanges = changeIndex(terrainOutlines(terrainBounds));
	const lanesById = new Map<string, LaneEntry>();
	const cache: LaneCache = {
		lanesById,
		parcels,
		linearToleranceM,
		sampleGround: site.sampleGround,
		revisionKey
	};
	let recomputedLaneCount = 0;
	return {
		cache,
		readRecomputedLaneCount: () => recomputedLaneCount,
		addLane(input: LaneInput, clear: FrontageClearance, output: LaneOutput) {
			let entry = reusable?.lanesById.get(input.lane.id);
			if (
				!entry ||
				!sameLane(entry.input, input) ||
				touches(parcelChanges, entry.frontage) ||
				touches(terrainChanges, entry.terrain)
			) {
				entry = createLaneEntry(site, input, clear, linearToleranceM);
				recomputedLaneCount++;
			}
			// A cached entry holds the exact data used by the last computation.
			// Replay in the current plan's lane and portal order.
			lanesById.set(input.lane.id, entry);
			for (const [id, node] of entry.output.nodes) output.nodes.set(id, node);
			for (const [id, nodeId] of entry.output.portalNodeIds) output.portalNodeIds.set(id, nodeId);
			for (const link of entry.output.links) output.links.push(link);
		}
	};
}
