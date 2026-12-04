import { displacement, dotProduct } from '../../core/geometry';
import { defaults } from '../../../config/address-space';
import type { SpatialJoint } from './spatial-joints';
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

function readContractions(pieces: readonly SpatialPiece[]) {
	const parents = new Map<string, SpatialJoint>();
	function root(joint: SpatialJoint) {
		let first = joint;
		for (let parent = parents.get(first.id); parent; parent = parents.get(first.id)) first = parent;
		return first;
	}
	return {
		root,
		contract(this: void) {
			let found = false;
			for (const { faces } of pieces)
				for (const loop of faces)
					for (const [i, vertex] of loop.entries()) {
						const a = root(vertex);
						const b = root(loop[(i + 1) % loop.length]);
						if (a.id === b.id) continue;
						const delta = displacement(a.position, b.position);
						if (dotProduct(delta, delta) > defaults.faceTurnToleranceM2) continue;
						const [keep, drop] = [a, b].sort(compareAnchors);
						parents.set(drop.id, keep);
						found = true;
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

/** Contracts cut edges below the metric resolution implied by the face area tolerance.
 * Applying each contraction to every incident face preserves matching boundary loops. */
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
