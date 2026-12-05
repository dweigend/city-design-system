import { length, readLoopAreaVector } from '../../core/geometry';
import { defaults } from '../../../config/address-space';
import { liesOnBoundary, type SpatialJoint } from './spatial-joints';
import { cleanFaces, closeMeasuredSolid } from './solid';

export type SpatialPiece = Readonly<{
	id: string;
	bay: string;
	plan: string;
	level: number;
	source: string;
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
		drop.boundaries.every((boundary) => liesOnBoundary(keep.coordinate, boundary));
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
	const parents: (SpatialJoint | undefined)[] = [];
	const areas = new WeakMap<readonly SpatialJoint[], number>();
	function root(joint: SpatialJoint) {
		let first = joint;
		for (let parent = parents[first.ordinal]; parent; parent = parents[first.ordinal])
			first = parent;
		return first;
	}
	function resolveFace(face: readonly SpatialJoint[]) {
		if (!face.some(({ ordinal }) => parents[ordinal])) return face;
		return cleanFaces([face.map(root)])[0];
	}
	function merge([keep, drop]: JointPair) {
		for (const plane of drop.boundaries)
			if (!keep.boundaries.includes(plane)) keep.boundaries.push(plane);
		parents[drop.ordinal] = keep;
	}
	function shortEdges(loop: readonly SpatialJoint[]) {
		let changed = false;
		for (let i = 0; i < loop.length; i++) {
			const a = root(loop[i]);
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
		const loop = resolveFace(face);
		if (!loop) return false;
		let area = areas.get(loop);
		if (area === undefined) {
			area = length(readLoopAreaVector(loop.map(({ position }) => position)));
			if (loop === face) areas.set(face, area);
		}
		if (area > defaults.faceTurnToleranceM2) return false;
		const pair = shortestContraction(loop);
		if (!pair) return false;
		merge(pair);
		return true;
	}
	return {
		resolveFace,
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
		face
			.map(({ ordinal }) => ordinal)
			.sort((a, b) => a - b)
			.join(',')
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
export function closeSpatialPieces(pieces: readonly SpatialPiece[]) {
	const { resolveFace, contract } = readContractions(pieces);
	const close = ({ id, bay, plan, level, source }: SpatialPiece, faces: SpatialPiece['faces']) => ({
		...closeMeasuredSolid(id, bay, faces),
		plan,
		level,
		source
	});
	if (!contract()) return pieces.map((piece) => close(piece, piece.faces));
	while (contract()) {
		// A contraction can bring the endpoints of another cut edge within tolerance.
	}
	return pieces.flatMap((piece) => {
		const loops = removeFoldedFaces(
			piece.faces.map(resolveFace).filter((loop) => loop !== undefined)
		);
		return loops.length < /* Exact arithmetic: minimum faces of a closed volume. */ 4
			? []
			: [close(piece, loops)];
	});
}
