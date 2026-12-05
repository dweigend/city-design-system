import type { Bounds3, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable, Surface } from '../../../../../../lib/scene/surface';

/** Accumulates triangle bodies of one surface into a single mesh drawable. */
export class MeshSink {
	readonly positions: number[] = [];
	readonly indices: number[] = [];
	readonly groups: number[] = [];

	add(points: readonly Vec3[], triangles: readonly number[]) {
		const base = this.positions.length / 3;
		for (const [x, y, z] of points) this.positions.push(x, y, z);
		for (const index of triangles) this.indices.push(base + index);
		this.groups.push(this.indices.length);
	}

	drawable(id: string, surface: Surface, creaseAngleRad?: number): Drawable | undefined {
		if (!this.indices.length) return undefined;
		return {
			id,
			...surface,
			shape: { kind: 'mesh', positions: this.positions, indices: this.indices },
			...(creaseAngleRad !== undefined && {
				creaseAngleRad,
				creaseGroups: this.groups
			})
		};
	}
}

const signedPow = (value: number, exponent: number) =>
	Math.sign(value) * Math.abs(value) ** exponent;

/** A rounded box: a superellipsoid with half extents `half` and squareness `e` (0 box, 1 ball). */
export function capsule(sink: MeshSink, center: Vec3, half: Vec3, e: number, steps = 20) {
	const rows = Math.max(6, Math.round(steps / 2));
	const points: Vec3[] = [];
	const triangles: number[] = [];
	for (let i = 0; i <= rows; i++) {
		const phi = -Math.PI / 2 + (Math.PI * i) / rows;
		const c = signedPow(Math.cos(phi), e);
		const z = signedPow(Math.sin(phi), e);
		for (let j = 0; j < steps; j++) {
			const theta = (2 * Math.PI * j) / steps + Math.PI / steps;
			points.push([
				center[0] + half[0] * c * signedPow(Math.cos(theta), e),
				center[1] + half[1] * c * signedPow(Math.sin(theta), e),
				center[2] + half[2] * z
			]);
		}
	}
	for (let i = 0; i < rows; i++)
		for (let j = 0; j < steps; j++) {
			const a = i * steps + j;
			const b = i * steps + ((j + 1) % steps);
			const c = (i + 1) * steps + ((j + 1) % steps);
			const d = (i + 1) * steps + j;
			triangles.push(a, b, c, a, c, d);
		}
	sink.add(points, triangles);
}

const boxFaces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];

/** An axis-aligned box from its minimum to its maximum corner. */
export function box(sink: MeshSink, min: Vec3, max: Vec3) {
	const [x0, y0, z0] = min;
	const [x1, y1, z1] = max;
	sink.add(
		[
			[x0, y0, z0],
			[x1, y0, z0],
			[x1, y1, z0],
			[x0, y1, z0],
			[x0, y0, z1],
			[x1, y0, z1],
			[x1, y1, z1],
			[x0, y1, z1]
		],
		boxFaces
	);
}

/** A box centred on `center` with full size `size`. */
export function block(sink: MeshSink, center: Vec3, size: Vec3) {
	box(
		sink,
		[center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2],
		[center[0] + size[0] / 2, center[1] + size[1] / 2, center[2] + size[2] / 2]
	);
}

/** A slab from `a` to `b` with horizontal width across and thickness below the line. */
export function slab(sink: MeshSink, a: Vec3, b: Vec3, width: number, thickness: number) {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const run = Math.hypot(dx, dy) || 1;
	const sx = (-dy / run) * (width / 2);
	const sy = (dx / run) * (width / 2);
	const corner = (p: Vec3, side: number, drop: number): Vec3 => [
		p[0] + sx * side,
		p[1] + sy * side,
		p[2] - drop
	];
	sink.add(
		[
			corner(a, -1, thickness),
			corner(b, -1, thickness),
			corner(b, 1, thickness),
			corner(a, 1, thickness),
			corner(a, -1, 0),
			corner(b, -1, 0),
			corner(b, 1, 0),
			corner(a, 1, 0)
		],
		boxFaces
	);
}

/** An open tube along +X from `x0` to `x1` around the axis `(y, z)`. */
export function tube(
	sink: MeshSink,
	x0: number,
	x1: number,
	y: number,
	z: number,
	radius: number,
	steps = 18
) {
	const points: Vec3[] = [];
	const triangles: number[] = [];
	for (const x of [x0, x1])
		for (let j = 0; j < steps; j++) {
			const t = (2 * Math.PI * j) / steps;
			points.push([x, y + radius * Math.cos(t), z + radius * Math.sin(t)]);
		}
	for (let j = 0; j < steps; j++) {
		const k = (j + 1) % steps;
		triangles.push(j, k, steps + k, j, steps + k, steps + j);
	}
	sink.add(points, triangles);
}

/** Bounds of every mesh position in the given drawables. */
export function readBounds(drawables: readonly Drawable[]): Bounds3 {
	const min: [number, number, number] = [Infinity, Infinity, Infinity];
	const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
	for (const { shape } of drawables) {
		if (shape.kind !== 'mesh') continue;
		const p = shape.positions;
		for (let i = 0; i < p.length; i += 3)
			for (let k = 0; k < 3; k++) {
				min[k] = Math.min(min[k], p[i + k]);
				max[k] = Math.max(max[k], p[i + k]);
			}
	}
	return { min, max };
}
