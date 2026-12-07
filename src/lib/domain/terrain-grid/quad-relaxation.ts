import { defaults } from '../../../config/terrain-grid';
import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { readEdgeIncidence } from '../../core/topology';
import { ringMean, type Candidate } from './carrier';
import { meetsQuality } from './metrics';

function rotate([x, y]: Vec2, turns: number): Vec2 {
	// Exact arithmetic: quarter turns of a vector.
	const rotations = [
		[x, y],
		[-y, x],
		[-x, -y],
		[y, -x]
	] as const;
	return rotations[turns % rotations.length];
}

function squareTargets(quad: Candidate) {
	const [x, y] = ringMean(quad.corners);
	const local = quad.corners.map(({ xy: [u, v] }) => [u - x, v - y] as const);
	const aligned = local.map((point, i) => rotate(point, local.length - i));
	const average: Vec2 = [
		aligned.reduce((sum, point) => sum + point[0], 0) / aligned.length,
		aligned.reduce((sum, point) => sum + point[1], 0) / aligned.length
	];
	return local.map(([u, v], i): Vec2 => {
		const [targetX, targetY] = rotate(average, i);
		return [targetX - u, targetY - v];
	});
}

function readDisplacements(quads: readonly Candidate[]) {
	const zero = /* Exact arithmetic: initial displacement sum and contribution count. */ 0;
	const forces = new Map<string, { x: number; y: number; count: number }>();
	for (const quad of quads) {
		const targets = squareTargets(quad);
		for (const [{ id }, [dx, dy]] of quad.corners.map((node, i) => [node, targets[i]] as const)) {
			const force = forces.get(id) ?? { x: zero, y: zero, count: zero };
			force.x += dx;
			force.y += dy;
			force.count++;
			forces.set(id, force);
		}
	}
	return forces;
}

function moveQuads(
	quads: readonly Candidate[],
	boundary: ReadonlySet<string>,
	scale: number,
	forces: ReturnType<typeof readDisplacements>
) {
	return quads.map(({ id, corners }): Candidate => ({
		id,
		corners: corners.map((node) => {
			if (boundary.has(node.id)) return node;
			const { x, y, count } = required(forces.get(node.id), 'incident quad target');
			return {
				id: node.id,
				xy: [node.xy[0] + (scale * x) / count, node.xy[1] + (scale * y) / count]
			};
		})
	}));
}

function relaxStep(quads: readonly Candidate[], boundary: ReadonlySet<string>) {
	const forces = readDisplacements(quads);
	let scale: number = defaults.townscaperRelaxationStep;
	const half = /* Exact arithmetic: halve a rejected relaxation step. */ 0.5;
	for (let i = 0; i < defaults.townscaperRelaxationRetries; i++, scale *= half) {
		const next = moveQuads(quads, boundary, scale, forces);
		if (next.every(({ corners }) => meetsQuality(corners.map(({ xy }) => xy)))) return next;
	}
	return quads;
}

export function relaxQuads(quads: readonly Candidate[]) {
	const sides = readEdgeIncidence(
		quads.map(({ id, corners }) => ({ id, vertexIds: corners.map(({ id }) => id) }))
	);
	const boundary = new Set(sides.flatMap(({ from, to, opposite }) => (opposite ? [] : [from, to])));
	let result = quads;
	for (let i = 0; i < defaults.townscaperRelaxationPasses; i++)
		result = relaxStep(result, boundary);
	return result;
}
