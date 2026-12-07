import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { Parcel } from '../../domain/cell-space';

type Ray = { x: number; y: number; radius: number; z: number };

/** Reads the ground surface defined by the parcel's sampled carrier corners. Mean-value
 * coordinates reproduce affine ground and interpolate along each boundary of a simple ring. */
export function readGroundSurface(parcel: Parcel, ground: ReadonlyMap<string, number>) {
	const samples = parcel.corners.map(({ id, position }) => ({
		position,
		z: required(ground.get(id), 'carrier corner elevation')
	}));
	const base = samples[0].z;
	if (samples.every(({ z }) => z === base)) return () => base;

	return ([x, y]: Vec2) => {
		const rays: Ray[] = samples.map(({ position: [px, py], z }) => ({
			x: px - x,
			y: py - y,
			radius: Math.hypot(px - x, py - y),
			z
		}));
		return interpolate(rays, base);
	};
}

function interpolate(rays: readonly Ray[], base: number) {
	const corner = rays.find(({ radius }) => radius === 0);
	if (corner) return corner.z;

	const tangents: number[] = [];
	for (const [i, a] of rays.entries()) {
		const b = rays[(i + 1) % rays.length];
		const cross = a.x * b.y - a.y * b.x;
		const dot = a.x * b.x + a.y * b.y;
		const radii = a.radius * b.radius;
		if (dot < 0 && cross === 0) return a.z + (b.z - a.z) * (a.radius / (a.radius + b.radius));
		// Equivalent half-angle forms avoid cancellation near both zero and a straight angle.
		tangents.push(dot >= 0 ? cross / (radii + dot) : (radii - dot) / cross);
	}
	let weights = 0;
	let rise = 0;
	for (const [i, { z, radius }] of rays.entries()) {
		const previous = (i + rays.length - 1) % rays.length;
		const weight = (tangents[previous] + tangents[i]) / radius;
		weights += weight;
		rise += weight * (z - base);
	}
	return base + rise / weights;
}
