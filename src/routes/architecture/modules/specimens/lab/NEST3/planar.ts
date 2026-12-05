import {
	booleanOpDWithPolyTree,
	ClipType,
	EndType,
	FillRule,
	inflatePathsD,
	JoinType,
	PolyTreeD,
	type PathD,
	type PathsD,
	type PolyPathD
} from 'clipper2-ts';
import { ShapeUtils, Vector2 } from 'three/webgpu';
import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { acrylicLook } from '../NEST2/frame';
import { hull } from '../NEST2/ground';
import type { Box3 } from '../NEST2/insert';
import { collarLook } from '../NEST2/r2-params';

/** A planar acrylic plate: its inner-face outline (a planar loop) and outward unit normal. The
 * plate grows from the outline outward by the wall thickness. */
export type Plate = Readonly<{ id: string; outline: readonly Vec3[]; normal: Vec3 }>;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit = (a: Vec3): Vec3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** The plate's own frame: origin, in-plane u and v, outward normal n. */
export function frameOf(plate: Plate) {
	const o = plate.outline[0];
	let u: Vec3 = [0, 0, 0];
	for (let i = 1; i < plate.outline.length && Math.hypot(...u) < 1e-6; i++)
		u = sub(plate.outline[i], o);
	u = unit(u);
	const n = unit(plate.normal);
	const v = cross(n, u);
	const to2 = (p: Vec3): Vec2 => [dot(sub(p, o), u), dot(sub(p, o), v)];
	const to3 = (x: number, y: number, w: number): Vec3 => [
		o[0] + u[0] * x + v[0] * y + n[0] * w,
		o[1] + u[1] * x + v[1] * y + n[1] * w,
		o[2] + u[2] * x + v[2] * y + n[2] * w
	];
	return { o, u, v, n, to2, to3 };
}

/** The section of a box with the plane at depth w in the plate's frame, as a convex polygon in
 * (u, v): the exact opening a box cuts when it passes through the plate. */
export function boxSection(plate: Plate, box: Box3, w: number): Vec2[] {
	const f = frameOf(plate);
	const corner = (i: number): Vec3 => [box[i & 1 ? 1 : 0], box[i & 2 ? 3 : 2], box[i & 4 ? 5 : 4]];
	const dist = (p: Vec3) => dot(sub(p, f.o), f.n) - w;
	const points: Vec2[] = [];
	for (let i = 0; i < 8; i++)
		for (const bit of [1, 2, 4]) {
			if (i & bit) continue;
			const a = corner(i);
			const b = corner(i | bit);
			const da = dist(a);
			const db = dist(b);
			if (da * db > 0 || da === db) continue;
			const k = da / (da - db);
			points.push(
				f.to2([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k])
			);
		}
	return points.length >= 3 ? hull(points) : [];
}

export const toPath = (ring: readonly Vec2[]): PathD => ring.map(([x, y]) => ({ x, y }));

export function regions(subject: PathsD, clip: PathsD, type: ClipType) {
	const tree = new PolyTreeD();
	booleanOpDWithPolyTree(type, subject, clip, tree, FillRule.NonZero, 5);
	const ring = (node: PolyPathD) => (node.poly ?? []).map(({ x, y }) => new Vector2(x, y));
	const out: { contour: Vector2[]; holes: Vector2[][] }[] = [];
	const walk = (parent: PolyPathD) => {
		for (let i = 0; i < parent.count; i++) {
			const outer = parent.child(i);
			const kids = Array.from({ length: outer.count }, (_, j) => outer.child(j));
			out.push({ contour: ring(outer), holes: kids.map(ring) });
			for (const kid of kids) walk(kid);
		}
	};
	walk(tree);
	return out;
}

/** Extrudes regions between depths w0 and w1 of the plate frame. Edges on the outer contour
 * that lie on an opening, and all hole rings, are cut edges. */
function extrude(
	plate: Plate,
	parts: { contour: Vector2[]; holes: Vector2[][] }[],
	w0: number,
	w1: number,
	onCut: (x: number, y: number) => boolean
) {
	const f = frameOf(plate);
	const positions: number[] = [];
	const indices: number[] = [];
	const edges: number[] = [];
	const cuts: number[] = [];
	for (const { contour, holes } of parts) {
		if (contour.length < 3) continue;
		const rings = [contour, ...holes];
		const flat = rings.flat();
		const n = flat.length;
		const base = positions.length / 3;
		for (const w of [w0, w1]) for (const { x, y } of flat) positions.push(...f.to3(x, y, w));
		for (const [a, b, c] of ShapeUtils.triangulateShape(contour, holes))
			indices.push(base + a, base + b, base + c, base + c + n, base + b + n, base + a + n);
		let start = 0;
		rings.forEach((r, ri) => {
			for (let i = 0; i < r.length; i++) {
				const a = start + i;
				const b = start + ((i + 1) % r.length);
				indices.push(base + a, base + b, base + b + n, base + a, base + b + n, base + a + n);
				const pa = f.to3(r[i].x, r[i].y, w0);
				const pb = f.to3(r[(i + 1) % r.length].x, r[(i + 1) % r.length].y, w0);
				const qa = f.to3(r[i].x, r[i].y, w1);
				const qb = f.to3(r[(i + 1) % r.length].x, r[(i + 1) % r.length].y, w1);
				const mid = [
					(r[i].x + r[(i + 1) % r.length].x) / 2,
					(r[i].y + r[(i + 1) % r.length].y) / 2
				];
				const target = ri > 0 || onCut(mid[0], mid[1]) ? cuts : edges;
				target.push(...pa, ...pb, ...qa, ...qb, ...pa, ...qa);
			}
			start += r.length;
		});
	}
	return { positions, indices, edges, cuts };
}

function onRing(rings: readonly Vec2[][], x: number, y: number) {
	const e = 2e-3;
	return rings.some((ring) =>
		ring.some((a, i) => {
			const b = ring[(i + 1) % ring.length];
			const dx = b[0] - a[0];
			const dy = b[1] - a[1];
			const l2 = dx * dx + dy * dy || 1;
			const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
			return Math.hypot(a[0] + dx * k - x, a[1] + dy * k - y) < e;
		})
	);
}

/** The individual cut and its intended collar envelope, in the plate frame.
 * Keeping the unclipped envelope exposes frames truncated by a panel edge. */
export type Opening = Readonly<{ volumeId: string; cuts: Vec2[][]; frames: Vec2[][] }>;

/** A plate pierced by boxes (the plate is the `insert` host, each box a guest in pierce mode):
 * the exact box sections at mid-thickness, grown by the clearance, are cut out; every opening
 * gets a collar sleeve reaching `collarDepthM` to both sides, clipped to the plate. */
export function piercedPlate(
	plate: Plate,
	guests: readonly { id: string; box: Box3 }[],
	o: Readonly<{ t: number; clearanceM: number; collarM: number; collarDepthM: number }>
) {
	const f = frameOf(plate);
	const outline = toPath(plate.outline.map(f.to2));
	const sectionOf = (box: Box3) => boxSection(plate, box, o.t / 2);
	const sections = guests.map(({ box }) => sectionOf(box)).filter((s) => s.length >= 3);
	const holes = sections.length
		? inflatePathsD(sections.map(toPath), o.clearanceM, JoinType.Miter, EndType.Polygon, 4)
		: [];
	const holeRings = holes.map((h) => h.map(({ x, y }): Vec2 => [x, y]));
	const body = extrude(plate, regions([outline], holes, ClipType.Difference), 0, o.t, (x, y) =>
		onRing(holeRings, x, y)
	);
	const out: Drawable[] = [];
	const cutRings = (paths: PathsD) => paths.map((path) => path.map(({ x, y }): Vec2 => [x, y]));
	const result = { plate, drawables: out, openings: [] as Opening[] };
	const shape = { kind: 'mesh', positions: body.positions, indices: body.indices } as const;
	if (!body.indices.length) return result;
	out.push({
		id: `nest3-${plate.id}`,
		shape,
		color: acrylicLook.color,
		finish: 'glass',
		opacity: acrylicLook.opacity,
		stroke: acrylicLook.stroke,
		strokeSegments: body.edges
	});
	if (!holes.length) return result;
	out.push({
		id: `nest3-${plate.id}-cut`,
		shape,
		color: '--nest-acrylic-cut',
		finish: 'line',
		strokeSegments: body.cuts,
		stroke: { color: '--nest-acrylic-cut', width: 2.4, opacity: 1, hidden: 0.5, recede: 0.15 }
	});
	const sleeves = inflatePathsD(holes, o.collarM, JoinType.Miter, EndType.Polygon, 4);
	const ringTree = regions(sleeves, holes, ClipType.Difference);
	const ringPaths = ringTree.map(({ contour, holes: h }) =>
		[contour, ...h].map((r) => r.map((p) => ({ x: p.x, y: p.y })))
	);
	const clipped = ringPaths.flatMap((paths) => regions(paths, [outline], ClipType.Intersection));
	const collar = extrude(plate, clipped, -o.collarDepthM, o.t + o.collarDepthM, () => true);
	if (collar.indices.length)
		out.push({
			id: `nest3-${plate.id}-collar`,
			shape: { kind: 'mesh', positions: collar.positions, indices: collar.indices },
			color: collarLook.color,
			finish: 'glass',
			opacity: collarLook.opacity,
			stroke: collarLook.stroke,
			strokeSegments: collar.cuts
		});
	if (collar.indices.length) {
		for (const { id, box } of guests) {
			const section = sectionOf(box);
			if (section.length < 3) continue;
			const cut = inflatePathsD(
				[toPath(section)],
				o.clearanceM,
				JoinType.Miter,
				EndType.Polygon,
				4
			);
			if (!regions(cut, [outline], ClipType.Intersection).length) continue;
			const envelope = inflatePathsD(cut, o.collarM, JoinType.Miter, EndType.Polygon, 4);
			result.openings.push({ volumeId: id, cuts: cutRings(cut), frames: cutRings(envelope) });
		}
	}
	return result;
}
