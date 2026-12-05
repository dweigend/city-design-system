import { ClipType } from 'clipper2-ts';
import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicPlate, type AcrylicStyle } from '../NEST/acrylic';
import { groundFrame, hull, offsetConvex, rightNormal } from '../NEST2/ground';
import type { Box3 } from '../NEST2/insert';
import type { PlacedVolume } from './nest-core';
import { piercedPlate, regions, toPath, type Plate } from './planar';

/** One vertical shell wall: inner-face plan edge a → b (counterclockwise), outward normal n,
 * rim height. Walls are axis-aligned except the corner chamfers. */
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

/** Splits plan edges where the block behind them changes height, so each wall stands in front
 * of one block: a vertex goes in at every block boundary whose two sides get different rims. */
export function splitAtHosts(
	ring: readonly Vec2[],
	footprints: readonly Box3[],
	rimOf: (a: Vec2, b: Vec2) => number
): Vec2[] {
	const minPieceM = 0.05;
	return ring.flatMap((a, i): Vec2[] => {
		const b = ring[(i + 1) % ring.length];
		const axis = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 0 : 1;
		if (Math.abs(b[1 - axis] - a[1 - axis]) > 1e-6) return [a];
		const at = (c: number): Vec2 => (axis === 0 ? [c, a[1]] : [a[0], c]);
		const [from, to] = [a[axis], b[axis]];
		const cuts = footprints
			.flatMap((f) => [f[2 * axis], f[2 * axis + 1]])
			.filter(
				(c) =>
					Math.min((c - from) * Math.sign(to - from), (to - c) * Math.sign(to - from)) > minPieceM
			)
			.sort((x, y) => (x - y) * Math.sign(to - from));
		const points = [a, ...cuts.map(at)];
		return points.filter((q, k) => {
			if (k === 0) return true;
			const prev = points[k - 1];
			const next = points[k + 1] ?? b;
			return Math.abs(rimOf(prev, q) - rimOf(q, next)) > 1e-6;
		});
	});
}

/** Local rim: a wall rises to the top of the block directly behind it plus the parapet, so no
 * empty acrylic stands above a lower wing. The block behind is the highest host whose offset
 * footprint holds the wall's midpoint. */
export function localRim(
	hosts: readonly Readonly<{ box: Box3 }>[],
	o: number,
	parapetM: number
): (a: Vec2, b: Vec2) => number {
	return (a, b) => {
		const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const tops = hosts
			.filter(
				({ box }) =>
					m[0] >= box[0] - o - 1e-4 &&
					m[0] <= box[1] + o + 1e-4 &&
					m[1] >= box[2] - o - 1e-4 &&
					m[1] <= box[3] + o + 1e-4
			)
			.map(({ box }) => box[5]);
		return Math.max(...(tops.length ? tops : hosts.map(({ box }) => box[5]))) + parapetM;
	};
}

/** The walls of a plan; `rimOf` gives each wall its rim from its plan edge. */
export function shellWalls(polygon: readonly Vec2[], rimOf: (a: Vec2, b: Vec2) => number): Wall[] {
	return polygon.map((a, index) => {
		const b = polygon[(index + 1) % polygon.length];
		const n = rightNormal(a, b);
		return { index, a, b, n, rim: rimOf(a, b) };
	});
}

/** The coping: a thin, denser acrylic cap with a lip on every wall top, so each panel ends in
 * a finished edge. */
const copingStyle: Partial<AcrylicStyle> = {
	fill: '--nest-acrylic-collar',
	opacity: '--alpha-nest-acrylic-collar-r2',
	edge: '--nest-acrylic-cut',
	edgeWidthPx: 2,
	edgeOpacity: 1
};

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
		copingM: number;
		copingLipM: number;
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
	const coping = walls.map(({ index, a, b, n, rim }) => {
		const lip = p.copingLipM;
		const shift = (q: Vec2, k: number): Vec3 => [q[0] + n[0] * k, q[1] + n[1] * k, rim + p.copingM];
		return acrylicPlate(
			`nest3-m3-coping-${index}`,
			[shift(a, -lip), shift(b, -lip), shift(b, t + lip), shift(a, t + lip)],
			{ thicknessM: p.copingM, outward: [0, 0, 1], style: copingStyle }
		);
	});
	const junctions: [Vec3, Vec3][] = [];
	const supports = [
		...frame.filter(({ id }) => !id.includes('-bollard-')),
		...coping,
		...ground.props
	];
	return {
		panels,
		polygon: [...polygon],
		junctions,
		frame: [...frame, ...coping, ...ground.props],
		supports,
		drawables: [...panels.flatMap((panel) => panel.drawables), ...coping, ...frame, ...ground.props]
	};
}
