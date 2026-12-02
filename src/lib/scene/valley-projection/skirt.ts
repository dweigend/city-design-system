import { createSedimentProfile, sedimentSlots } from '../../domain/valley';
import type { ReachFrame } from './frame';
import { mesh, type Mesh } from './water';

type Point = { x: number; y: number; z: number };

function addSide(
	mesh: Mesh,
	points: readonly Point[],
	top: (i: number) => number,
	bottom: (i: number) => number,
	closeBase: boolean
) {
	const start = mesh.positions.length / 3;
	for (const [i, { x, y }] of points.entries()) mesh.positions.push(x, y, top(i), x, y, bottom(i));
	for (let i = 1; i < points.length; i++) {
		const a = start + 2 * (i - 1);
		const b = a + /* Exact arithmetic: each skirt column contributes two vertices. */ 2;
		mesh.indices.push(a, a + 1, b, b, a + 1, b + 1);
		if (closeBase) {
			mesh.indices.push(/* Exact arithmetic: base fan origin index. */ 0, b + 1, a + 1);
		}
	}
}

export function skirt(
	sides: readonly (readonly Point[])[],
	bottom: number,
	frame: ReachFrame,
	scale: number,
	minimumDepthM: number,
	sedimentSeed?: number
) {
	const profile = sedimentSeed === undefined ? undefined : createSedimentProfile(sedimentSeed);
	const slots = profile ? sedimentSlots : sedimentSlots.slice(0, 1);
	const parts = slots.map((slot) => ({ id: slot, slot, shape: mesh() }));
	parts[0].shape.positions = /* Exact arithmetic: base fan starts at the local XY origin. */ [
		0,
		0,
		bottom
	];
	for (const side of sides) {
		const contacts = profile
			? side.map(({ x, y, z }) => {
					const [worldX, worldY] = frame.toWorld(x, y);
					return profile(worldX, worldY, (z - bottom) / scale, minimumDepthM).map(
						(heightM) => bottom + heightM * scale
					);
				})
			: undefined;
		for (const [layer, { shape }] of parts.entries()) {
			addSide(
				shape,
				side,
				(i) => contacts?.[i][layer] ?? side[i].z,
				(i) => contacts?.[i][layer - 1] ?? bottom,
				layer === 0
			);
		}
	}
	return parts;
}
