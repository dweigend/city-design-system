import { distance, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import type { createPolygonIndex } from '../../core/polygon-index';
import {
	createMovementNetwork,
	type MovementLink,
	type MovementNode
} from '../../domain/movement-network';
import type { Parcel } from '../../domain/parcels';
import type { createSandboxDocument, SandboxPlacement } from '../../domain/sandbox-document';
import { readEditedHouseBuild } from './columns';
import type { PlacedSandboxHouse, SandboxHouseResult } from './house';
import type { readCityMovement } from '../city-movement';

type Document = ReturnType<typeof createSandboxDocument>;
type Movement = ReturnType<typeof readCityMovement>;

export const connectionAsset = 'access/walkway';
const prefix = 'house-connection/';

export function connectionHost(parcelId: string) {
	return { kind: 'graph-edge', id: prefix + parcelId } as const;
}

export function readConnectionParcel(id: string) {
	return id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
}

function readLaneNode(movement: Movement, portalId: string) {
	const portal = movement.portalNodeIds.get(portalId);
	if (!portal) return undefined;
	const approach = movement.network.edges.find(({ id }) => id === 'access/' + portalId);
	const laneNode = approach?.nodeIds.find((id) => id !== portal) ?? portal;
	return movement.network.readNode(laneNode);
}

// Clip in the landing's local frame. Convex clipping preserves the signed area of the
// intersection even when the subject ring is concave. A shared boundary has zero area.
function clip(ring: readonly Vec2[], side: (point: Vec2) => number): Vec2[] {
	const inside: Vec2[] = [];
	for (const [i, a] of ring.entries()) {
		const b = ring[(i + 1) % ring.length];
		const from = side(a);
		const to = side(b);
		if (from >= 0) inside.push(a);
		if ((from < 0 && to > 0) || (from > 0 && to < 0)) {
			const t = from / (from - to);
			inside.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return inside;
}

function createLanding(a: Vec2, b: Vec2, widthM: number, toleranceM: number) {
	const span = distance(a, b);
	if (span <= toleranceM) return undefined;
	const alongX = (b[0] - a[0]) / span;
	const alongY = (b[1] - a[1]) / span;
	const half = widthM / 2;
	const outline: Vec2[] = [
		[a[0] - alongY * half, a[1] + alongX * half],
		[a[0] + alongY * half, a[1] - alongX * half],
		[b[0] + alongY * half, b[1] - alongX * half],
		[b[0] - alongY * half, b[1] + alongX * half]
	];

	function overlaps(quad: readonly Vec2[]) {
		let ring = quad.map(([x, y]): Vec2 => [
			(x - a[0]) * alongX + (y - a[1]) * alongY,
			(y - a[1]) * alongX - (x - a[0]) * alongY
		]);
		const sides: readonly ((point: Vec2) => number)[] = [
			([x]) => x,
			([x]) => span - x,
			([, y]) => y + half,
			([, y]) => half - y
		];
		for (const side of sides) ring = clip(ring, side);
		return Math.abs(measurePolygon(ring).area) > toleranceM * toleranceM;
	}
	return { outline, overlaps };
}

function readEntrance(house: PlacedSandboxHouse, placement: SandboxPlacement, [x, y]: Vec3) {
	let entrance: Vec3 | undefined;
	let best = Infinity;
	for (const { footprintM, bounds } of readEditedHouseBuild(house, placement.cellOverrides).geometry
		.bodies) {
		if (bounds.min[2] > house.space.baseZ) continue;
		for (const [i, [a, b]] of footprintM.entries()) {
			const [c, d] = footprintM[(i + 1) % footprintM.length];
			const dx = c - a;
			const dy = d - b;
			const lengthSquared = dx * dx + dy * dy;
			if (!lengthSquared) continue;
			const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / lengthSquared));
			const point: Vec2 = [a + dx * t, b + dy * t];
			const gap = distance([x, y], point);
			if (gap < best) {
				best = gap;
				entrance = [...point, bounds.min[2]];
			}
		}
	}
	return entrance;
}

export function createHouseConnections(
	movement: Movement,
	parcelsById: ReadonlyMap<string, Parcel>,
	polygons: ReturnType<typeof createPolygonIndex<Parcel>>,
	resolveHouse: (placement: SandboxPlacement) => SandboxHouseResult | undefined,
	toleranceM: number
) {
	const landingNodes = new Map<string, MovementNode | undefined>();

	function readLandingNode(parcelId: string) {
		const parcel = parcelsById.get(parcelId);
		if (!parcel || parcel.publicUse) return undefined;
		if (!landingNodes.has(parcelId))
			landingNodes.set(parcelId, readLaneNode(movement, parcel.portalId));
		return landingNodes.get(parcelId);
	}

	function readApproach(document: Document, parcelId: string, widthM: number) {
		const placement = document.readPlacement({ kind: 'parcel', id: parcelId });
		const house = placement && resolveHouse(placement);
		if (!placement || house?.status !== 'placed') return { status: 'no-house' } as const;
		const planned = house.portal.approach;
		const portalNode = movement.portalNodeIds.get(house.portal.id);
		const to =
			planned && portalNode ? movement.network.readNode(portalNode) : readLandingNode(parcelId);
		if (!to) return { status: 'no-path' } as const;
		const entrance = readEntrance(house, placement, to.position);
		if (!entrance) return { status: 'no-path' } as const;
		const [x, y] = entrance;
		const [u, v] = to.position;
		const landing = createLanding([x, y], [u, v], widthM, toleranceM);
		if (!landing) return { status: 'no-path' } as const;
		const blocked = polygons.someCandidate(landing.outline, ({ id }) => {
			const peer = id === parcelId ? placement : document.readPlacement({ kind: 'parcel', id });
			const occupied = id === parcelId ? house : peer && resolveHouse(peer);
			if (!peer || occupied?.status !== 'placed') return false;
			return readEditedHouseBuild(occupied, peer.cellOverrides).geometry.bodies.some(
				({ bounds, footprintM }) =>
					bounds.min[2] <= occupied.space.baseZ && landing.overlaps(footprintM)
			);
		});
		if (blocked) return { status: 'landing-overlap' } as const;
		const from: MovementNode = {
			id: 'house-entrance/' + parcelId,
			position: entrance,
			level: 'ground'
		};
		const link: MovementLink<'walkway'> = {
			id: connectionHost(parcelId).id,
			kind: 'walkway',
			nodeIds: [from.id, to.id],
			cost: distance(from.position, to.position)
		};
		return { status: 'available', from, to, link } as const;
	}

	function readActive(document: Document) {
		return document.readPlacements().flatMap((placement) => {
			if (placement.assetId !== connectionAsset || placement.host.kind !== 'graph-edge') return [];
			const parcelId = readConnectionParcel(placement.host.id);
			if (parcelId === undefined) return [];
			const { width } = placement.params;
			const approach = readApproach(document, parcelId, width);
			return approach.status === 'available' ? [{ placement, parcelId, width, ...approach }] : [];
		});
	}

	return {
		readLandingNode,
		readApproach,
		readActive,
		readNetwork(document: Document) {
			const active = readActive(document);
			if (!active.length) return movement.network;
			return createMovementNetwork(
				[...movement.network.nodes, ...active.map(({ from }) => from)],
				[...movement.network.edges, ...active.map(({ link }) => link)]
			);
		}
	};
}
