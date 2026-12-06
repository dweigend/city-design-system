import {
	isPointInsideSimpleRing,
	measurePointSegmentDistance,
	type Vec2,
	type Vec3
} from '../../lib/core/geometry';
import type { MovementNetwork } from '../../lib/domain/movement-network';

import {
	houseLimbs,
	length,
	readWaterSources,
	readHouseWater,
	type Laying,
	type Limb
} from './network-ends';
import { type ModuleInfrastructurePort, type WaterStorage } from '../../lib/domain/module-body';
import type { StoreSite, SupplyHouse, SupplyKind, SupplySystem } from './network-types';

export type {
	StoreSite,
	SupplyBranch,
	SupplyHouse,
	SupplyKind,
	SupplySystem
} from './network-types';

type Sampler = (
	x: number,
	y: number
) => { height: number; waterKind: unknown; waterClearance: number };

const span = ([ax, ay]: Vec2 | Vec3, [bx, by]: Vec2 | Vec3) => Math.hypot(ax - bx, ay - by);

function clearsHouse(center: Vec2, radius: number, outline: readonly Vec2[]) {
	return (
		!isPointInsideSimpleRing(center, outline) &&
		outline.every(
			(point, index) =>
				measurePointSegmentDistance(center, point, outline[(index + 1) % outline.length]) > radius
		)
	);
}

/**
 * Places the pair on open ground beside the lane network. Each candidate lies `offsetM` outward
 * from a ground node. A disk enclosing its footprint must clear the bank and all house polygons.
 * Water takes the lowest eligible site with room for a battery; power takes the farthest eligible
 * site from it. Returns undefined when no clear pair fits.
 */
export function readStoreSites(
	network: Pick<MovementNetwork, 'nodes'>,
	houses: readonly (readonly Vec2[])[],
	sampleGround: Sampler,
	{ offsetM, radiusM }: Readonly<{ offsetM: number; radiusM: Readonly<Record<SupplyKind, number>> }>
): Readonly<Record<SupplyKind, StoreSite>> | undefined {
	const nodes = network.nodes.filter(({ level }) => level === 'ground');
	if (nodes.length < 2) return undefined;
	const cx = nodes.reduce((sum, { position }) => sum + position[0], 0) / nodes.length;
	const cy = nodes.reduce((sum, { position }) => sum + position[1], 0) / nodes.length;
	const candidates = nodes.flatMap(({ id, position: [x, y] }) => {
		const reach = Math.hypot(x - cx, y - cy) || 1;
		const center: Vec2 = [x + ((x - cx) / reach) * offsetM, y + ((y - cy) / reach) * offsetM];
		const { height, waterKind, waterClearance } = sampleGround(...center);
		if (waterKind !== null || !Number.isFinite(height)) return [];
		const clears = (radius: number) =>
			waterClearance > radius && houses.every((outline) => clearsHouse(center, radius, outline));
		const site: StoreSite = { nodeId: id, ground: [...center, height] };
		return [{ site, water: clears(radiusM.water), power: clears(radiusM.power) }];
	});
	const byId = (a: StoreSite, b: StoreSite) =>
		a.nodeId < b.nodeId ? -1 : Number(a.nodeId > b.nodeId);
	const batteries = candidates.filter(({ power }) => power).map(({ site }) => site);
	const waterSites = candidates
		.filter(({ water }) => water)
		.map(({ site }) => site)
		.sort((a, b) => a.ground[2] - b.ground[2] || byId(a, b));
	const separation = radiusM.water + radiusM.power;
	for (const water of waterSites) {
		const [power] = batteries
			.filter(({ ground }) => span(ground, water.ground) > separation)
			.sort((a, b) => span(b.ground, water.ground) - span(a.ground, water.ground) || byId(a, b));
		if (power) return { water, power };
	}
}

type Reach = Pick<MovementNetwork, 'readNode' | 'readRoute'>;
/** The lanes of one walk toward the store that no earlier walk has laid, each drawn toward the
 * store. `toStoreM` is the conduit length from the walk's first node to the store. */
function laneLimbs(
	route: NonNullable<ReturnType<Reach['readRoute']>>,
	toStoreM: number,
	laid: ReadonlySet<string>,
	place: (point: Vec3) => Vec3
) {
	const limbs: [string, Limb][] = [];
	let remaining = toStoreM;
	for (const [index, edge] of route.edges.entries()) {
		remaining -= edge.lengthM;
		if (laid.has(edge.id)) continue;
		const forward = edge.nodeIds[0] === route.nodes[index];
		const points = (forward ? edge.points : edge.points.toReversed()).map(place);
		limbs.push([edge.id, { role: 'lane', points, lengthM: edge.lengthM, outletM: remaining }]);
	}
	return limbs;
}

function readHouseWalk(network: Reach, house: SupplyHouse, store: string, trunkM: number) {
	if (house.nodeId === undefined) return;
	const node = network.readNode(house.nodeId);
	if (!node) return;
	const route = network.readRoute(node.id, store);
	if (!route) return;
	const toStoreM = trunkM + route.edges.reduce((sum, { lengthM }) => sum + lengthM, 0);
	return { node, route, toStoreM };
}

/**
 * Lays one system over the lane network: every connected house follows its shortest walk to the
 * store's lane node, and the lanes those walks share become one conduit each. A house with a
 * supplying roof adds a riser from that roof to its door. All conduits are shifted sideways by
 * `shift` and lifted `liftM` above the lane, in world meters.
 */
export function readSupplySystem(
	kind: SupplyKind,
	network: Reach,
	houses: readonly SupplyHouse[],
	site: StoreSite,
	laying: Laying
): SupplySystem {
	const [sx, sy] = laying.shift;
	const place = ([x, y, z]: Vec3): Vec3 => [x + sx, y + sy, z + laying.liftM];
	const root = network.readNode(site.nodeId);
	if (!root) throw new RangeError('unknown-store-node: ' + site.nodeId);
	const trunk = [place(root.position), place(site.ground)];
	const trunkM = length(trunk);
	const lanes = new Map<string, Limb>();
	const ends: Limb[] = [];
	const served: number[] = [];
	const waterStorage: WaterStorage[] = [];
	const waterPorts: ModuleInfrastructurePort[] = [];
	for (const house of houses) {
		const walk = readHouseWalk(network, house, root.id, trunkM);
		if (!walk) continue;
		const { route, node, toStoreM } = walk;
		for (const [id, limb] of laneLimbs(route, toStoreM, new Set(lanes.keys()), place)) {
			lanes.set(id, limb);
		}
		served.push(house.index);
		const door = place([...house.door, node.position[2]]);
		const water = readHouseWater(kind, house);
		waterStorage.push(...(water?.stores ?? []));
		waterPorts.push(...(water?.ports ?? []));
		ends.push(
			...houseLimbs(
				house,
				place(node.position),
				toStoreM,
				laying,
				door,
				readWaterSources(water?.ports, place)
			)
		);
	}
	const branches = [
		{ role: 'trunk' as const, points: trunk, lengthM: trunkM, outletM: 0 },
		...lanes.values(),
		...ends
	].map((branch, index) => ({ ...branch, id: `${kind}/${index}` }));
	return {
		kind,
		site,
		branches,
		served,
		...readWaterMetadata(waterStorage, waterPorts)
	};
}

function readWaterMetadata(
	waterStorage: readonly WaterStorage[],
	waterPorts: readonly ModuleInfrastructurePort[]
) {
	return {
		...(waterStorage.length && { waterStorage }),
		...(waterPorts.length && { waterPorts })
	};
}
