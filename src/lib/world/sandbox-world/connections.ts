import { convexHull, distance, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { readRibbonRim } from '../../core/mesh';
import type { createPolygonIndex } from '../../core/polygon-index';
import {
	createMovementNetwork,
	type MovementLink,
	type MovementNode
} from '../../domain/movement-network';
import type { Parcel } from '../../domain/parcels';
import type { createSandboxDocument, SandboxPlacement } from '../../domain/sandbox-document';
import type { SandboxHouseResult } from './house';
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

function createLanding(points: readonly Vec3[], widthM: number, toleranceM: number) {
	const rims = points.map((_, i) =>
		readRibbonRim(points, i, widthM, 0)
			.slice(0, 2)
			.map(([x, y]): Vec2 => [x, y])
	);
	const strips = rims.slice(1).map((rim, i) => convexHull([...rims[i], ...rim]));
	return {
		outline: convexHull(rims.flat()),
		overlaps(quad: readonly Vec2[]) {
			return strips.some((strip) => {
				let ring = quad;
				for (const [i, [x, y]] of strip.entries()) {
					const [u, v] = strip[(i + 1) % strip.length];
					ring = clip(ring, ([a, b]) => (u - x) * (b - y) - (v - y) * (a - x));
				}
				return Math.abs(measurePolygon(ring).area) > toleranceM * toleranceM;
			});
		}
	};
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
		const entrance = house.build.anchors.find(({ name }) => name === 'entrance');
		if (!entrance) return { status: 'no-path' } as const;
		const {
			position,
			normal: [nx, ny]
		} = entrance;
		const [x, y, z] = position;
		const [u, v] = to.position;
		if (distance([x, y], [u, v]) <= toleranceM) return { status: 'no-path' } as const;

		function clear(points: readonly Vec3[]) {
			const landing = createLanding(points, widthM, toleranceM);
			return !polygons.someCandidate(landing.outline, ({ id }) => {
				const peer = id === parcelId ? placement : document.readPlacement({ kind: 'parcel', id });
				const occupied = id === parcelId ? house : peer && resolveHouse(peer);
				if (!peer || occupied?.status !== 'placed') return false;
				return occupied.build.geometry.bodies.some(
					({ bounds, footprintM }) =>
						bounds.min[2] <= occupied.space.baseZ + toleranceM && landing.overlaps(footprintM)
				);
			});
		}

		// Leave the threshold squarely before turning toward an oblique lane landing.
		let via: Vec3[] = [];
		if (!clear([position, to.position])) {
			const room = (u - x) * nx + (v - y) * ny;
			const depth = Math.min(widthM / 2, room / 2);
			if (depth <= toleranceM) return { status: 'landing-overlap' } as const;
			const landing: Vec3 = [x + nx * depth, y + ny * depth, z];
			if (!clear([position, landing, to.position])) return { status: 'landing-overlap' } as const;
			via = [landing];
		}
		const from: MovementNode = {
			id: 'house-entrance/' + parcelId,
			position,
			level: 'ground'
		};
		const link: MovementLink<'walkway'> = {
			id: connectionHost(parcelId).id,
			kind: 'walkway',
			nodeIds: [from.id, to.id],
			...(via.length && { via }),
			cost: via.length
				? distance(from.position, via[0]) + distance(via[0], to.position)
				: distance(from.position, to.position)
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
