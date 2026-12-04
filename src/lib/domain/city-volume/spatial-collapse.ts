import { length, readLoopAreaVector } from '../../core/geometry';
import { defaults } from '../../../config/address-space';
import { liesOnBoundary, type SpatialJoint } from './spatial-joints';
import { cleanFaces, closeSolid, type LatticeSolid } from './solid';

export type SpatialPiece = Readonly<{
	id: string;
	bay: string;
	faces: readonly (readonly SpatialJoint[])[];
}>;

function compareAnchors(a: SpatialJoint, b: SpatialJoint) {
	return (
		b.planRank - a.planRank ||
		Number(b.groundContact === true) - Number(a.groundContact === true) ||
		Number(b.onLevel) - Number(a.onLevel) ||
		(a.id < b.id ? -1 : 1)
	);
}

type JointPair = readonly [SpatialJoint, SpatialJoint];

function contraction(a: SpatialJoint, b: SpatialJoint): JointPair | undefined {
	if (a.id === b.id) return;
	const [preferred, other] = [a, b].sort(compareAnchors);
	const canKeep = (keep: SpatialJoint, drop: SpatialJoint) =>
		[...drop.boundaries].every((boundary) => liesOnBoundary(keep.coordinate, boundary));
	if (canKeep(preferred, other)) return [preferred, other];
	if (canKeep(other, preferred)) return [other, preferred];
}

function distanceSquared(a: SpatialJoint, b: SpatialJoint) {
	const x = b.position[0] - a.position[0];
	const y = b.position[1] - a.position[1];
	const z = b.position[2] - a.position[2];
	return x * x + y * y + z * z;
}

function shortestContraction(loop: readonly SpatialJoint[]) {
	let found: JointPair | undefined;
	let best = Infinity;
	for (const [i, a] of loop.entries()) {
		const b = loop[(i + 1) % loop.length];
		const distance = distanceSquared(a, b);
		if (distance >= best) continue;
		const candidate = contraction(a, b);
		if (!candidate) continue;
		found = candidate;
		best = distance;
	}
	return found;
}

function readContractions(pieces: readonly SpatialPiece[]) {
	const parents = new Map<string, SpatialJoint>();
	function root(joint: SpatialJoint) {
		let first = joint;
		for (let parent = parents.get(first.id); parent; parent = parents.get(first.id)) first = parent;
		return first;
	}
	function merge([keep, drop]: JointPair) {
		for (const plane of drop.boundaries) keep.boundaries.add(plane);
		parents.set(drop.id, keep);
	}
	function shortEdges(loop: readonly SpatialJoint[]) {
		let changed = false;
		for (const [i, joint] of loop.entries()) {
			const a = root(joint);
			const b = root(loop[(i + 1) % loop.length]);
			if (distanceSquared(a, b) > defaults.faceTurnToleranceM2) continue;
			const pair = contraction(a, b);
			if (!pair) continue;
			merge(pair);
			changed = true;
		}
		return changed;
	}
	function skinnyFace(face: readonly SpatialJoint[]) {
		const [loop] = cleanFaces([face.map(root)]);
		if (
			!loop ||
			length(readLoopAreaVector(loop.map(({ position }) => position))) >
				defaults.faceTurnToleranceM2
		)
			return false;
		const pair = shortestContraction(loop);
		if (!pair) return false;
		merge(pair);
		return true;
	}
	return {
		root,
		contract(this: void) {
			let found = false;
			for (const { faces } of pieces)
				for (const loop of faces) {
					const shortened = shortEdges(loop);
					const flattened = skinnyFace(loop);
					found = shortened || flattened || found;
				}
			return found;
		}
	};
}

function opposite(a: readonly SpatialJoint[], b: readonly SpatialJoint[]) {
	const start = b.findIndex(({ id }) => id === a[0].id);
	return a.every(({ id }, i) => id === b[(start - i + b.length) % b.length].id);
}

function removeFoldedFaces(faces: readonly (readonly SpatialJoint[])[]) {
	const incidences = Map.groupBy(faces, (face) =>
		JSON.stringify(face.map(({ id }) => id).toSorted())
	);
	return [...incidences.values()].flatMap((loops) => {
		const [a, b] = loops;
		return loops.length === /* Exact arithmetic: one face in each direction. */ 2 && opposite(a, b)
			? []
			: loops;
	});
}

/** Contracts short edges and undersized cut faces across all their incident loops.
 * The kept joint lies on every bay boundary touched by the removed joint. */
export function closeSpatialPieces(pieces: readonly SpatialPiece[]): LatticeSolid[] {
	const { root, contract } = readContractions(pieces);
	if (!contract()) return pieces.map(({ id, bay, faces }) => closeSolid(id, bay, faces));
	while (contract()) {
		// A contraction can bring the endpoints of another cut edge within tolerance.
	}
	return pieces.flatMap(({ id, bay, faces }) => {
		const loops = removeFoldedFaces(cleanFaces(faces.map((loop) => loop.map(root))));
		return loops.length < /* Exact arithmetic: minimum faces of a closed volume. */ 4
			? []
			: [closeSolid(id, bay, loops)];
	});
}
