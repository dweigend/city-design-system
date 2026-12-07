import type { StructuralColumn } from './columns';
import type { Vec2, Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { encodePair } from '../../core/ref';
import {
	bayAddresses,
	type BayFace,
	type BayRings,
	type LatticeBay,
	type LatticePoint
} from './bay-addresses';
import { cornerReader } from './foundation';
import { readFrameHub } from './frame-plan';
import { readConcaveTriangles, trianglePoints, type PlanTriangle } from './spatial-plan';
import { capHeight, fanTriangles, hasCollapsedDiagonal, prismParts } from './foundation-prism';
import { cleanFaces, closeSolid, prismFaces, type LatticeSolid } from './solid';

/** Stable addresses for full levels, joints and undirected members. Joint positions are world
 * XYZ meters, with Z up. Lists are detached and deeply frozen in plan/level traversal order. */
export type CityLattice = Readonly<{
	datumZ: number;
	levelHeightM: number;
	/** The optional band extruded from datum floor faces. Existing level labels stay independent. */
	basementLevel?: number;
	cells: readonly LatticeBay[];
	faces: readonly BayFace[];
	bayCorners: readonly LatticePoint[];
	nodes: readonly LatticePoint[];
	edges: readonly Readonly<{ id: string; from: string; to: string; rank?: 'chord' | 'strut' }>[];
	solids: readonly LatticeSolid[];
}>;

type Node = CityLattice['nodes'][number];
type Edge = CityLattice['edges'][number];

type Level = BayRings;
type Connect = (a: Node, b: Node) => void;

function box({ bottom, top }: Level, connect: Connect) {
	for (const [i, a] of bottom.entries()) {
		const j = (i + 1) % bottom.length;
		connect(a, bottom[j]);
		connect(top[i], top[j]);
		connect(a, top[i]);
	}
}

function braced(level: Level, connect: Connect) {
	box(level, connect);
	const { bottom, top } = level;
	for (const [i, a] of bottom.entries()) {
		const j = (i + 1) % bottom.length;
		// Both neighboring columns choose the same diagonal across the shared face.
		if (a.id < bottom[j].id) connect(a, top[j]);
		else connect(bottom[j], top[i]);
	}
}

function hubCapHeight(ring: readonly Node[], point: Vec2, triangles?: readonly PlanTriangle[]) {
	const z = ring[0].position[2];
	return ring.every(({ position }) => position[2] === z)
		? z
		: capHeight(ring, point, triangles && trianglePoints(ring, triangles));
}

function centered(
	level: Level,
	connect: Connect,
	plan: ReturnType<typeof readFrameHub>,
	ground: number | undefined,
	triangles?: readonly PlanTriangle[],
	planeMidpoint?: number
) {
	box(level, connect);
	if (!plan) return;
	const [x, y] = plan.point;
	const bottom = hubCapHeight(level.bottom, plan.point, triangles);
	const top = hubCapHeight(level.top, plan.point, triangles);
	if (bottom === undefined || top === undefined) return;
	const floor = Math.max(bottom, ground ?? -Infinity);
	if (top <= floor) return;
	const z = Math.max(floor, planeMidpoint ?? (bottom + top) / 2);
	const onGround = z === ground;
	const position: Vec3 = [x, y, z];
	const id = onGround
		? `${level.id.slice(0, level.id.lastIndexOf('/level/'))}/ground-center`
		: `${level.id}/center`;
	const hub = Object.freeze({
		id,
		position: Object.freeze(position),
		...(onGround && { groundContact: true as const })
	});
	for (const i of plan.braces) connect(hub, level.bottom[i]);
	for (const i of plan.braces) connect(hub, level.top[i]);
}

function tetrahedral(
	level: Level,
	connect: Connect,
	triangles: readonly PlanTriangle[] | undefined
) {
	braced(level, connect);
	const { bottom, top } = level;
	if (triangles) {
		for (const triangle of triangles) {
			for (const [i, a] of triangle.entries()) {
				const b = triangle[(i + 1) % triangle.length];
				const span = Math.abs(a - b);
				if (span === 1 || span === bottom.length - 1) continue;
				const [from, to] = bottom[a].id < bottom[b].id ? [a, b] : [b, a];
				connect(bottom[from], bottom[to]);
				connect(top[from], top[to]);
				connect(bottom[from], top[to]);
			}
		}
		return;
	}
	// A fan from the least-addressed corner fixes both copies of every horizontal face.
	const origin = bottom.reduce((least, node, i) => (node.id < bottom[least].id ? i : least), 0);
	for (let offset = 2; offset < bottom.length - 1; offset++) {
		const j = (origin + offset) % bottom.length;
		connect(bottom[origin], bottom[j]);
		connect(top[origin], top[j]);
		// Each triangular prism splits into three tetrahedra with low-to-high ID side diagonals.
		connect(bottom[origin], top[j]);
	}
}

const frames = { box, braced, centered, tetrahedral };

export type PrismVariant = keyof typeof frames;
export const prismVariants = Object.freeze(Object.keys(frames) as PrismVariant[]);

function columnMembers(
	variant: PrismVariant,
	first: Level,
	ring: readonly Vec2[],
	triangles: readonly PlanTriangle[] | undefined,
	datumZ: number,
	levelHeightM: number
) {
	if (variant === 'box' || variant === 'braced') return frames[variant];
	if (variant === 'centered') {
		const hub = readFrameHub(ring, triangles);
		const triangulatedGround =
			triangles && hub
				? required(hubCapHeight(first.bottom, hub.point, triangles), 'concave hub ground height')
				: undefined;
		const atSampledCenter = hub !== undefined && hub.anchors.length === ring.length;
		const ground =
			triangulatedGround !== undefined
				? atSampledCenter && first.groundAtHub !== undefined
					? Math.max(triangulatedGround, first.groundAtHub)
					: triangulatedGround
				: first.groundAtHub;
		return (bay: Level, connect: Connect) =>
			centered(
				bay,
				connect,
				hub,
				ground,
				triangles,
				triangles && datumZ + (bay.level + 0.5) * levelHeightM
			);
	}
	return (bay: Level, connect: Connect) => tetrahedral(bay, connect, triangles);
}

export function createFrame(
	columns: readonly StructuralColumn[],
	datumZ: number,
	variant: PrismVariant,
	levelHeightM: number
): CityLattice {
	let addMembers = box;
	const nodes = new Map<string, Node>();
	const edges = new Map<string, Edge>();
	const solids: LatticeSolid[] = [];
	function connect(a: Node, b: Node) {
		if (a.id === b.id) return;
		if (!nodes.has(a.id)) nodes.set(a.id, a);
		if (!nodes.has(b.id)) nodes.set(b.id, b);
		const [from, to] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
		const id = encodePair(from, to);
		if (!edges.has(id)) edges.set(id, Object.freeze({ id, from, to }));
	}
	let triangulate = false;
	let triangles: readonly PlanTriangle[] | undefined;

	const addresses = bayAddresses(
		columns,
		datumZ,
		cornerReader(datumZ, levelHeightM),
		levelHeightM,
		(bay, first) => {
			const { id, bottom, top } = bay;
			if (first) {
				const ring = bottom.map(({ position: [x, y] }): Vec2 => [x, y]);
				triangles = readConcaveTriangles(ring);
				triangulate = !triangles && hasCollapsedDiagonal(bottom, top);
				addMembers = columnMembers(variant, bay, ring, triangles, datumZ, levelHeightM);
			}
			addMembers(bay, connect);
			if (triangles) {
				const floors = trianglePoints(bottom, triangles);
				const ceilings = trianglePoints(top, triangles);
				for (const [i, floor] of floors.entries()) {
					const ceiling = ceilings[i];
					if (floor.every((joint, j) => joint === ceiling[j])) continue;
					solids.push(closeSolid(`${id}/part/${i}`, id, cleanFaces(prismFaces(floor, ceiling))));
				}
				return;
			}
			if (!triangulate) {
				solids.push(closeSolid(id, id, cleanFaces(prismFaces(bottom, top))));
				return;
			}
			const split = hasCollapsedDiagonal(bottom, top);
			const parts = split ? prismParts(bottom, top) : [{ bottom, top }];
			for (const [i, part] of parts.entries()) {
				const [floor, ceiling, ...sides] = prismFaces(part.bottom, part.top);
				solids.push(
					closeSolid(
						parts.length === 1 ? id : `${id}/part/${i}`,
						id,
						cleanFaces([...fanTriangles(floor), ...fanTriangles(ceiling), ...sides])
					)
				);
			}
		}
	);
	return Object.freeze({
		datumZ,
		levelHeightM,
		...addresses,
		nodes: Object.freeze([...nodes.values()]),
		edges: Object.freeze([...edges.values()]),
		solids: Object.freeze(solids)
	});
}
