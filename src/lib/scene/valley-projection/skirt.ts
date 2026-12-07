import { mesh, type Mesh } from './water';

type Point = { x: number; y: number; z: number };
type Column = { x: number; y: number; heights: readonly number[] };

function addSide(mesh: Mesh, columns: readonly Column[], layer: number) {
	const start = mesh.positions.length / 3;
	for (const { x, y, heights } of columns) {
		mesh.positions.push(x, y, heights[layer + 1], x, y, heights[layer]);
	}
	for (let i = 1; i < columns.length; i++) {
		const a = start + 2 * (i - 1);
		const b = a + /* Exact arithmetic: each skirt column contributes two vertices. */ 2;
		mesh.indices.push(a, a + 1, b, b, a + 1, b + 1);
		if (layer === 0) {
			mesh.indices.push(/* Exact arithmetic: base fan origin index. */ 0, b + 1, a + 1);
		}
	}
}

export function skirt(
	sides: readonly (readonly Point[])[],
	bottom: number,
	slots: readonly string[],
	readContacts?: (point: Point) => readonly number[]
) {
	const parts = slots.map((slot) => ({ id: slot, slot, shape: mesh() }));
	parts[0].shape.positions = /* Exact arithmetic: base fan starts at the local XY origin. */ [
		0,
		0,
		bottom
	];
	for (const side of sides) {
		const columns = side.map((point) => ({
			x: point.x,
			y: point.y,
			heights: [bottom, ...(readContacts?.(point) ?? []), point.z]
		}));
		for (const [layer, { shape }] of parts.entries()) {
			addSide(shape, columns, layer);
		}
	}
	return parts;
}
