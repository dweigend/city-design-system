import { defaults } from '../../../config/branching-growth';
import type { Vec3 } from '../../core/geometry';
import { createSweptTube } from '../../core/mesh';
import { PlaceableObject } from '../../core/object';
import { branchOrigin, type BranchGraph, type BranchRole } from './branch-graph';

const slots: readonly BranchRole[] = ['trunk', 'canopy', 'root'];
const up: Vec3 = /* Exact arithmetic: the positive Z unit normal. */ [0, 0, 1];

export type SubsurfaceLine = Readonly<{
	branchId: string;
	parentId: string | null;
	points: readonly Vec3[];
}>;

// Exact arithmetic: mesh positions are packed as consecutive XYZ triples.
export function buildBranchObject(graph: BranchGraph): PlaceableObject {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	const parts = graph.branches.map(({ id, role, points, radius }) => {
		const { body } = createSweptTube(points, {
			radius,
			radialSegments: defaults.branchingRadialSegments
		});
		for (let index = 0; index < body.positions.length; index += 3) {
			const x = body.positions[index];
			const y = body.positions[index + 1];
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
		}
		return { id, slot: role, shape: body };
	});
	return PlaceableObject.create({
		id: graph.id,
		slots,
		parts,
		footprint: { width: maxX - minX, depth: maxY - minY },
		anchors: [{ name: 'ground', position: branchOrigin, normal: up }]
	});
}

export function readSubsurfaceLines(graph: BranchGraph): readonly SubsurfaceLine[] {
	return graph.branches
		.filter(({ role }) => role === 'root')
		.map(({ id, parentId, points }) => ({
			branchId: id,
			parentId,
			points: points.map((point): Vec3 => [...point])
		}));
}
