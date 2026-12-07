import { isPointInsideSimpleRing, type Vec2 } from '../geometry';
import {
	compose,
	identity,
	mystic,
	project,
	readChildren,
	readXY,
	vertices,
	type Cluster,
	type LatticePoint,
	type Pose
} from './spectre-hierarchy';

type Box = readonly [left: number, bottom: number, right: number, top: number];
export type Leaf = { pose: Pose; ring: LatticePoint[]; xy: Vec2[] };

function readBox(points: readonly Vec2[]): Box {
	return points.reduce<Box>(
		([left, bottom, right, top], [x, y]) => [
			Math.min(left, x),
			Math.min(bottom, y),
			Math.max(right, x),
			Math.max(top, y)
		],
		[Infinity, Infinity, -Infinity, -Infinity]
	);
}

function meets([l, b, r, t]: Box, [left, bottom, right, top]: Box, margin: number): boolean {
	return l - margin <= right && r + margin >= left && b - margin <= top && t + margin >= bottom;
}

export function readPatch(
	hierarchy: readonly (readonly Pose[])[],
	depth: number,
	root: Pose,
	[halfWidth, halfHeight]: Vec2,
	margin: number
): { leaves: Leaf[]; center: Vec2 } | undefined {
	const boxes = new Map<string, Box>();
	function children(cluster: Cluster, level: number, pose: Pose) {
		return readChildren(cluster, hierarchy[level - 1]).map((child) => ({
			cluster: child.cluster,
			pose: compose(pose, child.pose)
		}));
	}
	function base(cluster: Cluster, pose: Pose) {
		return cluster === 'Gamma' ? [pose, compose(pose, mystic)] : [pose];
	}
	function extent(cluster: Cluster, level: number, pose: Pose): Box {
		const key = [cluster, level, pose.turn, pose.flip].join('/');
		let box = boxes.get(key);
		if (!box) {
			const orientation = { ...pose, offset: identity.offset };
			if (level === 0) {
				box = readBox(
					base(cluster, orientation).flatMap((leaf) =>
						vertices.map((vertex) => readXY(project(leaf, vertex)))
					)
				);
			} else {
				box = readBox(
					children(cluster, level, orientation).flatMap((child): Vec2[] => {
						const [left, bottom, right, top] = extent(child.cluster, level - 1, child.pose);
						return [
							[left, bottom],
							[right, top]
						];
					})
				);
			}
			boxes.set(key, box);
		}
		const [x, y] = readXY(pose.offset);
		return [box[0] + x, box[1] + y, box[2] + x, box[3] + y];
	}
	const [left, bottom, right, top] = extent('Delta', depth, root);
	const half = /* Exact arithmetic: midpoint and half extents. */ 2;
	const center: Vec2 = [(left + right) / half, (bottom + top) / half];
	const [x, y] = center;
	const window: Box = [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight];
	if (
		window[0] < left - margin ||
		window[1] < bottom - margin ||
		window[2] > right + margin ||
		window[3] > top + margin
	)
		return undefined;
	const leaves: Leaf[] = [];
	function visit(cluster: Cluster, level: number, pose: Pose) {
		if (!meets(extent(cluster, level, pose), window, margin)) return;
		if (level > 0) {
			for (const child of children(cluster, level, pose))
				visit(child.cluster, level - 1, child.pose);
			return;
		}
		for (const tile of base(cluster, pose)) {
			const ring = vertices.map((vertex) => project(tile, vertex));
			const xy = ring.map(readXY);
			if (meets(readBox(xy), window, margin)) leaves.push({ pose: tile, ring, xy });
		}
	}
	visit('Delta', depth, root);
	if (!covers(leaves, center, window, margin)) return undefined;
	return { leaves, center };
}

function key(point: LatticePoint): string {
	return point.flat().join(',');
}

function covers(leaves: readonly Leaf[], center: Vec2, window: Box, margin: number): boolean {
	const boundary = new Set<string>();
	let containsCenter = false;
	for (const { ring, xy } of leaves) {
		containsCenter ||= isPointInsideSimpleRing(center, xy);
		for (let index = 0; index < ring.length; index++) {
			const next = (index + 1) % ring.length;
			const a = key(ring[index]);
			const b = key(ring[next]);
			const box = readBox([xy[index], xy[next]]);
			if (meets(box, window, margin) && !boundary.delete(b + '/' + a)) boundary.add(a + '/' + b);
		}
	}
	// The chordal union covers the box if its center is covered and no exposed edge reaches
	// the box. Requiring room for the curve's convex hull preserves that coverage after bending.
	return containsCenter && boundary.size === 0;
}
