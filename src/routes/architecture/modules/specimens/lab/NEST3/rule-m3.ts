import { ClipType } from 'clipper2-ts';
import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { groundFrame, hull, offsetConvex, rightNormal } from '../NEST2/ground';
import type { Box3 } from '../NEST2/insert';
import type { PlacedVolume } from './nest-core';
import { piercedPlate, regions, toPath, type Plate } from './planar';

/** One vertical shell wall: inner-face plan edge a → b (counterclockwise), outward normal n,
 * rim height. Walls are axis-aligned because the plan is a rectilinear offset of the core. */
export type Wall = Readonly<{ index: number; a: Vec2; b: Vec2; n: Vec2; rim: number }>;

const signedArea = (ring: readonly Vec2[]) =>
	ring.reduce((s, a, i) => {
		const b = ring[(i + 1) % ring.length];
		return s + a[0] * b[1] - b[0] * a[1];
	}, 0) / 2;

function dropCollinear(ring: readonly Vec2[]): Vec2[] {
	const keep = (p: Vec2, a: Vec2, b: Vec2) =>
		Math.abs((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) > 1e-6;
	return ring.filter((a, i) =>
		keep(ring[(i + ring.length - 1) % ring.length], a, ring[(i + 1) % ring.length])
	);
}

/** Regelblatt step 2: the shell plan S_in is the rectilinear offset of the joint host
 * footprints by `shellOffsetM`. Wings set back from the main block leave re-entrant notches. */
export function shellPlan(footprints: readonly Box3[], o: number): Vec2[] {
	const rects = footprints.map((b) =>
		toPath([
			[b[0] - o, b[2] - o],
			[b[1] + o, b[2] - o],
			[b[1] + o, b[3] + o],
			[b[0] - o, b[3] + o]
		])
	);
	const parts = regions(rects, [], ClipType.Union);
	const outer = parts.reduce((best, part) =>
		Math.abs(signedArea(part.contour.map(({ x, y }): Vec2 => [x, y]))) >
		Math.abs(signedArea(best.contour.map(({ x, y }): Vec2 => [x, y])))
			? part
			: best
	);
	const ring = outer.contour.map(({ x, y }): Vec2 => [x, y]);
	if (signedArea(ring) < 0) ring.reverse();
	return dropCollinear(ring);
}

/** Chamfers every convex corner whose two edges are long enough by `chamferM`, so the shell
 * reads as a cut acrylic box; re-entrant corners stay sharp to keep the notches crisp. */
export function chamferConvex(ring: readonly Vec2[], chamferM: number, minEdgeM: number): Vec2[] {
	if (chamferM <= 0) return [...ring];
	const n = ring.length;
	const length = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
	return ring.flatMap((v, i): Vec2[] => {
		const prev = ring[(i + n - 1) % n];
		const next = ring[(i + 1) % n];
		const turn = (v[0] - prev[0]) * (next[1] - v[1]) - (v[1] - prev[1]) * (next[0] - v[0]);
		const [l0, l1] = [length(prev, v), length(v, next)];
		if (turn <= 0 || l0 < minEdgeM || l1 < minEdgeM) return [v];
		const along = (a: Vec2, b: Vec2, l: number, k: number): Vec2 => [
			a[0] + ((b[0] - a[0]) * k) / l,
			a[1] + ((b[1] - a[1]) * k) / l
		];
		return [along(v, prev, l0, chamferM), along(v, next, l1, chamferM)];
	});
}

/** The walls of a plan; `rimOf` gives each wall its rim from its outward normal (stepped rim). */
export function shellWalls(polygon: readonly Vec2[], rimOf: (n: Vec2) => number): Wall[] {
	return polygon.map((a, index) => {
		const b = polygon[(index + 1) % polygon.length];
		const n = rightNormal(a, b);
		return { index, a, b, n, rim: rimOf(n) };
	});
}

/** Regelblatt step 5: every wall is an acrylic plate and an `insert` host; each piercing
 * volume cuts its exact section with a collar. A notched baseplate carries the walls. */
export function buildShell(
	walls: readonly Wall[],
	polygon: readonly Vec2[],
	placed: readonly PlacedVolume[],
	p: Readonly<{
		z0: number;
		heightM: number;
		shellOffsetM: number;
		wallThicknessM: number;
		cutClearanceM: number;
		collarM: number;
		collarDepthM: number;
		reentrantDepthRatio: number;
	}>,
	/** Grounded props (canopy bearings) and ground-touching volume boxes the baseplate carries. */
	ground: Readonly<{ props: readonly Drawable[]; boxes: readonly Box3[] }>
) {
	const t = p.wallThicknessM;
	const at = (q: Vec2, z: number): Vec3 => [q[0], q[1], z];
	const plates: Plate[] = walls.map(({ index, a, b, n, rim }) => ({
		id: `m3-wall-${index}`,
		outline: [at(a, p.z0), at(b, p.z0), at(b, rim), at(a, rim)],
		normal: [n[0], n[1], 0]
	}));
	const guests = placed.flatMap((v) =>
		v.pierce && v.cutBox ? [{ id: v.spec.id, box: v.cutBox }] : []
	);
	const panels = plates.map((plate) =>
		piercedPlate(plate, guests, {
			t,
			clearanceM: p.cutClearanceM,
			collarM: p.collarM,
			collarDepthM: p.collarDepthM
		})
	);
	const frame = groundFrame({
		prefix: 'nest3-m3',
		footprint: offsetConvex(hull(polygon), t),
		groundBoxes: ground.boxes,
		legs: [],
		struts: [],
		z0: p.z0,
		heightM: p.heightM,
		t,
		offsetM: p.shellOffsetM,
		reentrantDepthRatio: p.reentrantDepthRatio,
		apronDir: [0, -1]
	});
	const junctions: [Vec3, Vec3][] = [];
	const supports = [...frame.filter(({ id }) => !id.includes('-bollard-')), ...ground.props];
	return {
		panels,
		polygon: [...polygon],
		junctions,
		frame: [...frame, ...ground.props],
		supports,
		drawables: [...panels.flatMap((panel) => panel.drawables), ...frame, ...ground.props]
	};
}
