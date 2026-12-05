import type { Vec3 } from '../../../../../../lib/core/geometry';

/** A point of a cross-section in the XZ plane: lateral x and height z, in meters. */
export type SectionPoint = readonly [number, number];

/** Indexed triangles of one or more convex solids, outward wound. */
export type MeshBuffers = { positions: number[]; indices: number[] };

/** A convex cross-section in the XZ plane, extruded along Y from `y0` to `y1`. */
export type Piece = Readonly<{ section: readonly SectionPoint[]; y0: number; y1: number }>;

/** An axis-aligned box as a piece. */
export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Piece {
	return {
		section: [
			[x0, z0],
			[x1, z0],
			[x1, z1],
			[x0, z1]
		],
		y0,
		y1
	};
}

function sub(a: Vec3, b: Vec3): Vec3 {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3) {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function mean(points: readonly Vec3[]): Vec3 {
	const sum = points.reduce<Vec3>((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
	return [sum[0] / points.length, sum[1] / points.length, sum[2] / points.length];
}

/** Appends one convex face as a fan, flipped so its normal points away from the solid center. */
function pushFace(out: MeshBuffers, face: readonly Vec3[], center: Vec3) {
	const normal = cross(sub(face[1], face[0]), sub(face[2], face[0]));
	const outward = dot(normal, sub(mean(face), center)) >= 0;
	const start = out.positions.length / 3;
	for (const p of face) out.positions.push(p[0], p[1], p[2]);
	for (let i = 1; i < face.length - 1; i++)
		if (outward) out.indices.push(start, start + i, start + i + 1);
		else out.indices.push(start, start + i + 1, start + i);
}

/** Appends a convex extruded piece. Degenerate pieces are skipped. */
export function pushPiece(out: MeshBuffers, { section, y0, y1 }: Piece) {
	if (y1 - y0 < 1e-4 || section.length < 3) return;
	const front = section.map(([x, z]): Vec3 => [x, y0, z]);
	const back = section.map(([x, z]): Vec3 => [x, y1, z]);
	const center = mean([...front, ...back]);
	pushFace(out, front, center);
	pushFace(out, back, center);
	for (let i = 0; i < section.length; i++) {
		const j = (i + 1) % section.length;
		pushFace(out, [front[i], front[j], back[j], back[i]], center);
	}
}

/** Merges pieces into one mesh. */
export function meshOf(pieces: readonly Piece[]): MeshBuffers {
	const out: MeshBuffers = { positions: [], indices: [] };
	for (const piece of pieces) pushPiece(out, piece);
	return out;
}

/** A rectangular opening in a wall that runs along Y: its Y span and its Z span. */
export type Opening = Readonly<{ y0: number; y1: number; z0: number; z1: number }>;

/** A wall slab spanning `x0..x1` that runs along Y with rectangular punch-through openings.
 * Openings must not overlap in Y. */
export function wallAlongY(
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	openings: readonly Opening[] = []
): Piece[] {
	const pieces: Piece[] = [];
	let cursor = y0;
	for (const o of [...openings].sort((a, b) => a.y0 - b.y0)) {
		pieces.push(box(x0, x1, cursor, o.y0, z0, z1));
		pieces.push(box(x0, x1, o.y0, o.y1, z0, o.z0));
		pieces.push(box(x0, x1, o.y0, o.y1, o.z1, z1));
		cursor = o.y1;
	}
	pieces.push(box(x0, x1, cursor, y1, z0, z1));
	return pieces;
}

/** A rectangle in a plate's (u, v) parameters. */
export type PlateHole = Readonly<{ u0: number; u1: number; v0: number; v1: number }>;

/** A plate: an outer face `origin + u·uAxis + v·vAxis` over `[u0, u1] × [v0, v1]` with
 * rectangular holes, and a thickness offset `depth(v)` to the inner face. All inner points must
 * lie in one plane. Built as one welded solid, so its hole sides follow `depth` exactly. */
export type Plate = Readonly<{
	origin: Vec3;
	uAxis: Vec3;
	vAxis: Vec3;
	u: readonly [number, number];
	v: readonly [number, number];
	depth: (v: number) => Vec3;
	holes?: readonly PlateHole[];
}>;

function add(a: Vec3, b: Vec3): Vec3 {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(a: Vec3, s: number): Vec3 {
	return [a[0] * s, a[1] * s, a[2] * s];
}

/** Appends a quad, flipped so its normal points along `toward`. */
function pushQuad(out: MeshBuffers, quad: readonly Vec3[], toward: Vec3) {
	const normal = cross(sub(quad[1], quad[0]), sub(quad[2], quad[0]));
	const start = out.positions.length / 3;
	for (const p of quad) out.positions.push(p[0], p[1], p[2]);
	if (dot(normal, toward) >= 0) out.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
	else out.indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
}

function breaks(range: readonly [number, number], cuts: number[]) {
	const inside = cuts.filter((c) => c > range[0] + 1e-6 && c < range[1] - 1e-6);
	return [...new Set([range[0], ...inside, range[1]])].sort((a, b) => a - b);
}

/** Appends a plate as cells of a shared grid: no T-junctions, so coplanar seams stay hidden. */
export function pushPlate(out: MeshBuffers, plate: Plate) {
	const holes = plate.holes ?? [];
	const us = breaks(plate.u, holes.flatMap((h) => [h.u0, h.u1]));
	const vs = breaks(plate.v, holes.flatMap((h) => [h.v0, h.v1]));
	const solid = (i: number, j: number) => {
		if (i < 0 || j < 0 || i >= us.length - 1 || j >= vs.length - 1) return false;
		const u = (us[i] + us[i + 1]) / 2;
		const v = (vs[j] + vs[j + 1]) / 2;
		return !holes.some((h) => u > h.u0 && u < h.u1 && v > h.v0 && v < h.v1);
	};
	const outer = (u: number, v: number) =>
		add(plate.origin, add(scale(plate.uAxis, u), scale(plate.vAxis, v)));
	const inner = (u: number, v: number) => add(outer(u, v), plate.depth(v));
	const mid = (vs[0] + vs[vs.length - 1]) / 2;
	const out_ = scale(plate.depth(mid), -1);
	for (let i = 0; i < us.length - 1; i++)
		for (let j = 0; j < vs.length - 1; j++) {
			if (!solid(i, j)) continue;
			const [a, b, c, d] = [
				[us[i], vs[j]],
				[us[i + 1], vs[j]],
				[us[i + 1], vs[j + 1]],
				[us[i], vs[j + 1]]
			] as const;
			pushQuad(out, [a, b, c, d].map(([u, v]) => outer(u, v)), out_);
			pushQuad(out, [a, b, c, d].map(([u, v]) => inner(u, v)), plate.depth(mid));
			const sides = [
				{ di: 0, dj: -1, e: [a, b] },
				{ di: 1, dj: 0, e: [b, c] },
				{ di: 0, dj: 1, e: [c, d] },
				{ di: -1, dj: 0, e: [d, a] }
			] as const;
			const centre = outer((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2);
			for (const { di, dj, e } of sides) {
				if (solid(i + di, j + dj)) continue;
				const [p, q] = e;
				const edgeMid = outer((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
				pushQuad(
					out,
					[outer(p[0], p[1]), outer(q[0], q[1]), inner(q[0], q[1]), inner(p[0], p[1])],
					sub(edgeMid, centre)
				);
			}
		}
}

/** Merges pieces and plates into one mesh. */
export function meshOfAll(pieces: readonly Piece[], plates: readonly Plate[]): MeshBuffers {
	const out = meshOf(pieces);
	for (const plate of plates) pushPlate(out, plate);
	return out;
}
