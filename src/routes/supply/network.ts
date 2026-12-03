import type { Vec2, Vec3 } from '../../lib/core/geometry';
import type { MovementNetwork } from '../../lib/domain/movement-network';

/** The two systems the chapter lays on the city. */
export type SupplyKind = 'water' | 'power';

/** One conduit of a system, drawn toward its store. `outletM` is the conduit length from its
 * last point to the store, so pulses on neighboring conduits stay in one train. */
export type SupplyBranch = Readonly<{
	id: string;
	role: 'riser' | 'stub' | 'lane' | 'trunk';
	points: readonly Vec3[];
	lengthM: number;
	outletM: number;
}>;

/** A house as the network needs it: where its door is, which lane node it opens onto and how
 * high the roof above the door stands. World meters. */
export type SupplyHouse = Readonly<{
	index: number;
	nodeId: string | undefined;
	door: Vec2;
	roofZ: number;
}>;

/** Where a store stands on open ground and which lane node its main reaches. */
export type StoreSite = Readonly<{ nodeId: string; ground: Vec3 }>;

/** One system as a tree of conduits that all lead to one store. */
export type SupplySystem = Readonly<{
	kind: SupplyKind;
	site: StoreSite;
	branches: readonly SupplyBranch[];
	/** Indices of the houses the tree reaches. */
	served: readonly number[];
}>;

type Sampler = (x: number, y: number) => { height: number; waterKind: unknown };

const span = ([ax, ay]: Vec2 | Vec3, [bx, by]: Vec2 | Vec3) => Math.hypot(ax - bx, ay - by);

function length(points: readonly Vec3[]) {
	let total = 0;
	for (let i = 1; i < points.length; i++)
		total += Math.hypot(
			points[i][0] - points[i - 1][0],
			points[i][1] - points[i - 1][1],
			points[i][2] - points[i - 1][2]
		);
	return total;
}

/**
 * Chooses open ground for the two stores beside the lane network. Each candidate lies `offsetM`
 * outward from a lane node, on dry ground at least `clearM` from every house corner. Water takes
 * the lowest candidate, where runoff arrives by itself; power takes the one farthest from it.
 * When no candidate is clear, the nodes themselves stand in. Returns undefined for a city with
 * fewer than two lane nodes.
 */
export function readStoreSites(
	network: Pick<MovementNetwork, 'nodes'>,
	corners: readonly Vec2[],
	sampleGround: Sampler,
	{ offsetM, clearM }: Readonly<{ offsetM: number; clearM: number }>
): Readonly<Record<SupplyKind, StoreSite>> | undefined {
	const nodes = network.nodes.filter(({ level }) => level === 'ground');
	if (nodes.length < 2) return undefined;
	const cx = nodes.reduce((sum, { position }) => sum + position[0], 0) / nodes.length;
	const cy = nodes.reduce((sum, { position }) => sum + position[1], 0) / nodes.length;
	const all = nodes.map(({ id, position: [x, y] }) => {
		const reach = Math.hypot(x - cx, y - cy) || 1;
		const spot: Vec2 = [x + ((x - cx) / reach) * offsetM, y + ((y - cy) / reach) * offsetM];
		const { height, waterKind } = sampleGround(...spot);
		const clear = waterKind === null && corners.every((corner) => span(corner, spot) >= clearM);
		return { nodeId: id, ground: [...spot, height] as Vec3, clear };
	});
	const open = all.filter(({ clear }) => clear);
	const pool = open.length >= 2 ? open : all;
	const byId = (a: { nodeId: string }, b: { nodeId: string }) =>
		a.nodeId < b.nodeId ? -1 : Number(a.nodeId > b.nodeId);
	const water = pool.toSorted((a, b) => a.ground[2] - b.ground[2] || byId(a, b))[0];
	const power = pool
		.filter((candidate) => candidate !== water)
		.toSorted(
			(a, b) => span(b.ground, water.ground) - span(a.ground, water.ground) || byId(a, b)
		)[0];
	const site = ({ nodeId, ground }: (typeof pool)[number]): StoreSite => ({ nodeId, ground });
	return { water: site(water), power: site(power) };
}

type Reach = Pick<MovementNetwork, 'readNode' | 'readRoute'>;
type Limb = Omit<SupplyBranch, 'id'>;
type Laying = Readonly<{ shift: Vec2; liftM: number; hasRiser: (house: SupplyHouse) => boolean }>;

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

/** Stub from the door to its lane node and, under a supplying roof, the riser above it. */
function houseLimbs(house: SupplyHouse, node: Vec3, toStoreM: number, laying: Laying, door: Vec3) {
	const stub = [door, node];
	const stubM = length(stub);
	// A door that stands on its node needs no stub; a zero-length conduit cannot carry a pulse.
	const hasStub = stubM > laying.liftM;
	const limbs: Limb[] = hasStub
		? [{ role: 'stub', points: stub, lengthM: stubM, outletM: toStoreM }]
		: [];
	if (!laying.hasRiser(house) || house.roofZ <= door[2]) return limbs;
	const foot = hasStub ? door : node;
	const riser: Vec3[] = [[foot[0], foot[1], house.roofZ], foot];
	limbs.push({
		role: 'riser',
		points: riser,
		lengthM: length(riser),
		outletM: toStoreM + (hasStub ? stubM : 0)
	});
	return limbs;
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
	for (const house of houses) {
		const node = house.nodeId === undefined ? undefined : network.readNode(house.nodeId);
		if (!node) continue;
		const route = network.readRoute(node.id, root.id);
		if (!route) continue;
		const toStoreM = trunkM + route.edges.reduce((sum, { lengthM }) => sum + lengthM, 0);
		const seen = new Set(lanes.keys());
		for (const [id, limb] of laneLimbs(route, toStoreM, seen, place)) lanes.set(id, limb);
		served.push(house.index);
		const door = place([...house.door, node.position[2]]);
		ends.push(...houseLimbs(house, place(node.position), toStoreM, laying, door));
	}
	const branches = [
		{ role: 'trunk' as const, points: trunk, lengthM: trunkM, outletM: 0 },
		...lanes.values(),
		...ends
	].map((branch, index) => ({ ...branch, id: `${kind}/${index}` }));
	return { kind, site, branches, served };
}
