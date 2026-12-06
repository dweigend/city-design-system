import { required } from '../../core/invariant';
import type { Vec2 } from '../../core/geometry';
import type { EvolutionGrid } from './window';

type Edge = Readonly<{ from: number; to: number; direction: number }>;

const directions = /* Exact arithmetic: counterclockwise cardinal edge directions. */ [0, 1, 2, 3];
const halfCell = /* Exact arithmetic: lattice corners are a half cell from the sample centers. */ 0.5;

function readSuccessor(outgoing: ReadonlyMap<number, Edge[]>, edge: Edge) {
	const neighbors = required(outgoing.get(edge.to), 'closed cell shore');
	const left = (edge.direction + 1) % directions.length;
	return neighbors.find(({ direction }) => direction === left) ?? neighbors[0];
}

function chainRings(outgoing: ReadonlyMap<number, Edge[]>, world: (vertex: number) => Vec2) {
	const seen = new Set<Edge>();
	const rings: (readonly Vec2[])[] = [];
	for (const edges of outgoing.values()) {
		for (const start of edges) {
			if (seen.has(start)) continue;
			const path = [start.from];
			const positions = new Map([
				[start.from, /* Exact arithmetic: the path begins at index zero. */ 0]
			]);
			let edge = start;
			do {
				seen.add(edge);
				const index = positions.get(edge.to);
				if (index === undefined) {
					positions.set(edge.to, path.length);
					path.push(edge.to);
				} else {
					// Split a pinch vertex into simple rings while retaining every edge.
					const loop = path.slice(index);
					rings.push(Object.freeze([...loop.map(world), world(edge.to)]));
					for (const corner of loop.slice(1)) positions.delete(corner);
					path.length = index + 1;
				}
				edge = readSuccessor(outgoing, edge);
			} while (edge !== start);
		}
	}
	return Object.freeze(rings);
}

export function createCellShore(cells: readonly number[], layout: EvolutionGrid) {
	const { columns, rows } = layout.grid;
	const stride = columns + 1;
	const vertices: Vec2[] = [];
	const indices: number[] = [];
	const byCorner = new Map<number, number>();
	const occupied = new Set(cells);
	const outgoing = new Map<number, Edge[]>();
	const world = (vertex: number): Vec2 =>
		Object.freeze(
			layout.position((vertex % stride) - halfCell, Math.floor(vertex / stride) - halfCell)
		);
	const vertexIndex = (vertex: number) => {
		const existing = byCorner.get(vertex);
		if (existing !== undefined) return existing;
		const index = vertices.length;
		vertices.push(world(vertex));
		byCorner.set(vertex, index);
		return index;
	};
	for (const cell of cells) {
		const column = cell % columns;
		const row = Math.floor(cell / columns);
		const near = row * stride + column;
		const far = near + stride;
		const corners = [near, near + 1, far + 1, far];
		const neighbors = [
			row > 0 && occupied.has(cell - columns),
			column < columns - 1 && occupied.has(cell + 1),
			row < rows - 1 && occupied.has(cell + columns),
			column > 0 && occupied.has(cell - 1)
		];
		const [a, b, c, d] = corners.map(vertexIndex);
		indices.push(a, b, c, a, c, d);
		for (const direction of directions) {
			if (neighbors[direction]) continue;
			const from = corners[direction];
			const to = corners[(direction + 1) % directions.length];
			const edge = { from, to, direction };
			const edges = outgoing.get(from);
			if (edges) edges.push(edge);
			else outgoing.set(from, [edge]);
		}
	}
	return {
		rings: chainRings(outgoing, world),
		vertices: Object.freeze(vertices),
		indices: Object.freeze(indices)
	};
}
