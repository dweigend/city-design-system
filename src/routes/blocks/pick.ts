import { crossProduct, displacement, dotProduct, type Vec3 } from '../../lib/core/geometry';
import type { Shape } from '../../lib/core/object';

/** A ray in world meters with a unit direction. */
export type Ray = Readonly<{ origin: Vec3; direction: Vec3 }>;

/** A pickable candidate: an identity and its filled shape. */
export type PickTarget<T> = Readonly<{ value: T; shape: Shape }>;

const epsilon = 1e-9;

/** b - a */
const sub = (b: Vec3, a: Vec3) => displacement(a, b);
const cross = crossProduct;
const dot = dotProduct;

/** Distance along the ray to a triangle, or Infinity for a miss (Möller–Trumbore, two-sided). */
function triangle({ origin, direction }: Ray, a: Vec3, b: Vec3, c: Vec3) {
	const ab = sub(b, a);
	const ac = sub(c, a);
	const p = cross(direction, ac);
	const det = dot(ab, p);
	if (Math.abs(det) < epsilon) return Infinity;
	const inverse = 1 / det;
	const s = sub(origin, a);
	const u = dot(s, p) * inverse;
	if (u < 0 || u > 1) return Infinity;
	const q = cross(s, ab);
	const v = dot(direction, q) * inverse;
	if (v < 0 || u + v > 1) return Infinity;
	const t = dot(ac, q) * inverse;
	return t > epsilon ? t : Infinity;
}

function meshDistance(ray: Ray, positions: readonly number[], indices: readonly number[]) {
	const at = (index: number): Vec3 => [
		positions[index * 3],
		positions[index * 3 + 1],
		positions[index * 3 + 2]
	];
	let nearest = Infinity;
	for (let i = 0; i < indices.length; i += 3)
		nearest = Math.min(
			nearest,
			triangle(ray, at(indices[i]), at(indices[i + 1]), at(indices[i + 2]))
		);
	return nearest;
}

/** Slab test against a box rotated about its vertical axis. */
function boxDistance(ray: Ray, shape: Extract<Shape, { kind: 'box' }>) {
	const cos = Math.cos(-shape.rotation);
	const sin = Math.sin(-shape.rotation);
	const turn = ([x, y, z]: Vec3): Vec3 => [x * cos - y * sin, x * sin + y * cos, z];
	const origin = turn(sub(ray.origin, shape.center));
	const direction = turn(ray.direction);
	let near = -Infinity;
	let far = Infinity;
	for (let axis = 0; axis < 3; axis++) {
		const half = shape.size[axis] / 2;
		if (Math.abs(direction[axis]) < epsilon) {
			if (Math.abs(origin[axis]) > half) return Infinity;
			continue;
		}
		const a = (-half - origin[axis]) / direction[axis];
		const b = (half - origin[axis]) / direction[axis];
		near = Math.max(near, Math.min(a, b));
		far = Math.min(far, Math.max(a, b));
	}
	if (near > far || far < 0) return Infinity;
	return near > 0 ? near : far;
}

/** Distance along the ray to a box or mesh shape; prisms are not picked. */
export function readShapeDistance(ray: Ray, shape: Shape) {
	if (shape.kind === 'mesh') return meshDistance(ray, shape.positions, shape.indices);
	if (shape.kind === 'box') return boxDistance(ray, shape);
	return Infinity;
}

/** The value of the nearest target the ray hits, or undefined when it hits none. */
export function pickNearest<T>(ray: Ray, targets: Iterable<PickTarget<T>>): T | undefined {
	let best: T | undefined;
	let distance = Infinity;
	for (const { value, shape } of targets) {
		const next = readShapeDistance(ray, shape);
		if (next < distance) {
			distance = next;
			best = value;
		}
	}
	return best;
}

/** The pointer fields a click reads. */
export type ClickEvent = Readonly<Pick<PointerEvent, 'type' | 'clientX' | 'clientY' | 'pointerId'>>;

/** Tells a click from a drag: `read` returns true on the release of a press that moved at most
 * `slopPx` CSS pixels, so a tap selects and a drag keeps orbiting the view. */
export function createClickTracker(slopPx: number) {
	let press: { x: number; y: number; id: number } | undefined;
	return {
		read({ type, clientX: x, clientY: y, pointerId: id }: ClickEvent) {
			if (type === 'pointerdown') press = { x, y, id };
			if (type === 'pointerdown' || !press || press.id !== id) return false;
			const moved = Math.hypot(x - press.x, y - press.y) > slopPx;
			const ended = type !== 'pointermove';
			if (moved || ended) {
				const click = !moved && type === 'pointerup';
				press = undefined;
				return click;
			}
			return false;
		}
	};
}
