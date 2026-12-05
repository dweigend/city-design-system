import { ShapeUtils, Vector2 } from 'three/webgpu';
import { required } from '../../../../../../lib/core/invariant';
import { intersect, offsetLine, type Point2 } from './dims';
import type { FaceKind, Solid } from './mesh';

/** A face region of one panel in (d, y): d runs along the outer section line in meters from the
 * segment start, y along the extrusion axis. Holes are openings through the panel. */
export type Region = Readonly<{
	contour: readonly Point2[];
	holes?: readonly (readonly Point2[])[];
}>;

type Line = readonly [Point2, Point2];

/** A shell section drawn in XZ as a chain of outer points with the interior on the left, so a
 * counter-clockwise ring offsets inward. Each segment carries the regions it fills along Y.
 * Open chains end on the given cut lines; joints are mitered. */
export type Chain = Readonly<{
	outer: readonly Point2[];
	closed: boolean;
	thickness: number;
	start?: Line;
	end?: Line;
	panels: readonly (readonly Region[])[];
}>;

type Vec3 = [number, number, number];
type Tri = readonly [number, number, number];

const EPS = 1e-9;

/** A rectangle region `[d0, d1] × [y0, y1]`, optionally with holes. */
export function rect(
	d0: number,
	d1: number,
	y0: number,
	y1: number,
	holes: readonly (readonly Point2[])[] = []
): Region {
	return { contour: box2(d0, d1, y0, y1), holes };
}

/** A rectangle loop in 2D. */
export function box2(a0: number, a1: number, b0: number, b1: number): Point2[] {
	return [
		[a0, b0],
		[a1, b0],
		[a1, b1],
		[a0, b1]
	];
}

/** Collects vertices and triangles; every triangle is wound to face its intended outside. */
class SolidBuilder {
	readonly positions: number[] = [];
	readonly caps: number[] = [];
	readonly sides: number[] = [];
	readonly capKinds: FaceKind[] = [];
	readonly sideKinds: FaceKind[] = [];

	vertex(p: Vec3): number {
		this.positions.push(...p);
		return this.positions.length / 3 - 1;
	}

	tri(into: number[], [a, b, c]: Tri, outward: Vec3, kind: FaceKind) {
		const p = (i: number): Vec3 => [
			this.positions[i * 3],
			this.positions[i * 3 + 1],
			this.positions[i * 3 + 2]
		];
		const [pa, pb, pc] = [p(a), p(b), p(c)];
		const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
		const v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
		const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
		if (Math.hypot(n[0], n[1], n[2]) < 1e-12) return;
		const dot = n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2];
		into.push(...(dot >= 0 ? [a, b, c] : [a, c, b]));
		(into === this.caps ? this.capKinds : this.sideKinds).push(kind);
	}

	/** Caps come first, so a shared edge between two panel faces registers the two real faces. */
	solid(): Solid {
		return {
			positions: this.positions,
			indices: [...this.caps, ...this.sides],
			kinds: [...this.capKinds, ...this.sideKinds]
		};
	}
}

/** Orients loops (contour counter-clockwise, holes clockwise) and triangulates the region. */
function prepare(region: Region) {
	const loop = (pts: readonly Point2[], cw: boolean) => {
		const v = pts.map(([a, b]) => new Vector2(a, b));
		if (ShapeUtils.isClockWise(v) !== cw) v.reverse();
		return v;
	};
	const contour = loop(region.contour, false);
	const holes = (region.holes ?? []).map((h) => loop(h, true));
	const loops = [contour, ...holes];
	const faces = ShapeUtils.triangulateShape(
		contour.map((v) => v.clone()),
		holes.map((h) => h.map((v) => v.clone()))
	);
	return { loops, faces };
}

/** Extrudes regions in a 2D parameter plane into one slab. `map(p, side)` places a parameter point
 * on the outer (0) or inner (1) face; `outward(side)` and `edgeOut(dir)` give the outside
 * directions of the caps and of a side face whose loop edge runs along `dir`. `capKind` and
 * `edgeKind` tag the faces by exposure. */
function extrude(
	out: SolidBuilder,
	regions: readonly Region[],
	map: (p: Vector2, side: 0 | 1) => Vec3,
	capOut: (side: 0 | 1) => Vec3,
	edgeOut: (dir: Vector2) => Vec3,
	capKind: (side: 0 | 1) => FaceKind,
	edgeKind: (p: Vector2, q: Vector2) => FaceKind,
	skipEdge: (p: Vector2, q: Vector2) => boolean = () => false
) {
	for (const region of regions) {
		const { loops, faces } = prepare(region);
		const flat = loops.flat();
		const outerIds = flat.map((p) => out.vertex(map(p, 0)));
		const innerIds = flat.map((p) => out.vertex(map(p, 1)));
		for (const [a, b, c] of faces) {
			out.tri(out.caps, [outerIds[a], outerIds[b], outerIds[c]], capOut(0), capKind(0));
			out.tri(out.caps, [innerIds[a], innerIds[b], innerIds[c]], capOut(1), capKind(1));
		}
		let base = 0;
		for (const loop of loops) {
			for (let i = 0; i < loop.length; i += 1) {
				const j = (i + 1) % loop.length;
				const [p, q] = [loop[i], loop[j]];
				if (skipEdge(p, q)) continue;
				const o = edgeOut(new Vector2(q.y - p.y, p.x - q.x));
				const [op, oq, ip, iq] = [
					outerIds[base + i],
					outerIds[base + j],
					innerIds[base + i],
					innerIds[base + j]
				];
				const kind = edgeKind(p, q);
				out.tri(out.sides, [op, oq, iq], o, kind);
				out.tri(out.sides, [op, iq, ip], o, kind);
			}
			base += loop.length;
		}
	}
}

function innerCorners(chain: Chain): Point2[] {
	const { outer, closed, thickness } = chain;
	const n = outer.length;
	const count = closed ? n : n - 1;
	const lines = Array.from({ length: count }, (_, i) =>
		offsetLine(outer[i], outer[(i + 1) % n], thickness)
	);
	return outer.map((_, i) => {
		if (!closed && i === 0)
			return intersect(...lines[0], ...required(chain.start, 'open chain start cut'));
		if (!closed && i === n - 1)
			return intersect(...lines[count - 1], ...required(chain.end, 'open chain end cut'));
		return intersect(...lines[(i - 1 + count) % count], ...lines[i % count]);
	});
}

/** The least y of all panel contours: the plane of the shell's front section face. */
function frontY(chain: Chain): number {
	return Math.min(...chain.panels.flat().flatMap((r) => r.contour.map(([, y]) => y)));
}

/** One welded solid for a whole shell section: every panel is a single slab with its openings
 * cut as real holes, and joints are mitered without internal faces, so the stage only draws
 * true corners, eaves, ridges and reveals. Outer caps are `outer`, inner caps `inner`, edges on
 * the front section plane `front`, every other edge (reveals, cut thickness) `side`. */
export function chainSolid(chain: Chain): Solid {
	const { outer, closed, thickness } = chain;
	const inner = innerCorners(chain);
	const y0 = frontY(chain);
	const capKind = (side: 0 | 1): FaceKind => (side ? 'inner' : 'outer');
	const edgeKind = (p: Vector2, q: Vector2): FaceKind =>
		Math.abs(p.y - y0) < EPS && Math.abs(q.y - y0) < EPS ? 'front' : 'side';
	const n = outer.length;
	const count = closed ? n : n - 1;
	const out = new SolidBuilder();
	for (let i = 0; i < count; i += 1) {
		const a = outer[i];
		const b = outer[(i + 1) % n];
		const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const u: Point2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
		const nrm: Point2 = [-u[1], u[0]];
		const along = (p: Point2) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
		const e0 = along(inner[i]);
		const e1 = along(inner[(i + 1) % n]);
		const hasPrev = closed || i > 0;
		const hasNext = closed || i < count - 1;
		const dIn = (d: number) =>
			d <= EPS ? e0 : d >= len - EPS ? e1 : Math.min(Math.max(d, e0), e1);
		const map = ({ x: d, y }: Vector2, side: 0 | 1): Vec3 => {
			const s = side ? dIn(d) : d;
			const t = side ? thickness : 0;
			return [a[0] + u[0] * s + nrm[0] * t, y, a[1] + u[1] * s + nrm[1] * t];
		};
		const capOut = (side: 0 | 1): Vec3 => (side ? [nrm[0], 0, nrm[1]] : [-nrm[0], 0, -nrm[1]]);
		const edgeOut = (dir: Vector2): Vec3 => [u[0] * dir.x, dir.y, u[1] * dir.x];
		const atJoint = (p: Vector2, q: Vector2) =>
			(hasPrev && Math.abs(p.x) < EPS && Math.abs(q.x) < EPS) ||
			(hasNext && Math.abs(p.x - len) < EPS && Math.abs(q.x - len) < EPS);
		extrude(out, chain.panels[i], map, capOut, edgeOut, capKind, edgeKind, atJoint);
	}
	return out.solid();
}

/** Extrudes an XZ polygon (convex or not) along Y into one solid; its y0 cap is `front`, its y1
 * cap `back`, its sides `side`. */
export function extrudeY(polygon: readonly Point2[], y0: number, y1: number): Solid {
	const out = new SolidBuilder();
	extrude(
		out,
		[{ contour: polygon }],
		({ x, y }, side) => [x, side ? y1 : y0, y],
		(side) => [0, side ? 1 : -1, 0],
		(dir) => [dir.x, 0, dir.y],
		(side) => (side ? 'back' : 'front'),
		() => 'side'
	);
	return out.solid();
}
