import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import type { Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { solidEdgeFaults, solidVolume, type LatticeSolid } from './solid';
import type { closeSpatialPieces } from './spatial-collapse';

const halfLiterM3 = /* Exact arithmetic: half a liter in cubic meters. */ 0.0005;
type Joint = Readonly<{ position: Vec3; ordinal: number }>;

type Piece = {
	fragment: Fragment;
	solid: LatticeSolid;
	plans: Set<string>;
	volume: number;
	faces: Map<string, readonly string[]>;
};

type FaceOwners = ReadonlyMap<string, { key: string; piece: Piece }[]>;
type Fragment = ReturnType<typeof closeSpatialPieces>[number];
type ReadJoint = (id: string) => Joint;

function readPiece(fragment: Fragment, joint: ReadJoint): Piece {
	const { solid, volume, plan } = fragment;
	return {
		fragment,
		solid,
		plans: new Set(solid.planCells ?? [plan]),
		volume: volume ?? solidVolume(solid, (id) => joint(id).position),
		faces: new Map(
			solid.faces.map((loop) => [
				loop
					.map((id) => joint(id).ordinal)
					.sort((a, b) => a - b)
					.join(','),
				loop
			])
		)
	};
}

function publish({ fragment, solid, plans, volume }: Piece): Fragment {
	if (solid === fragment.solid) return fragment;
	return {
		...fragment,
		volume,
		solid: Object.freeze({
			...solid,
			...(plans.size > 1 && { planCells: Object.freeze([...plans]) })
		})
	};
}

function readFaceOwners(pieces: readonly Piece[]) {
	return Map.groupBy(
		pieces.flatMap((piece) => [...piece.faces.keys()].map((key) => ({ key, piece }))),
		({ key }) => key
	);
}

function readNeighbors(piece: Piece, live: ReadonlySet<Piece>, owners: FaceOwners) {
	const neighbors = new Set(
		[...piece.faces.keys()].flatMap((key) =>
			(owners.get(key) ?? []).flatMap(({ piece: peer }) =>
				peer !== piece && live.has(peer) && peer.faces.has(key) ? [peer] : []
			)
		)
	);
	return [...neighbors].sort((a, b) => b.volume - a.volume);
}

function mergePiece(piece: Piece, peer: Piece, owners: FaceOwners) {
	const faces = new Map(peer.faces);
	for (const [key, loop] of piece.faces) if (!faces.delete(key)) faces.set(key, loop);
	const loops = [...faces.values()];
	const faults = solidEdgeFaults(loops);
	if (faults.open || faults.nonManifold || !loops.length) return false;
	peer.volume += piece.volume;
	peer.faces = faces;
	for (const plan of piece.plans) peer.plans.add(plan);
	peer.solid = { ...peer.solid, faces: Object.freeze(loops) };
	for (const key of piece.faces.keys()) owners.get(key)?.push({ key, piece: peer });
	return true;
}

/** Rejoins pieces of one source cell in the same storey and parcel group. The largest
 * original piece owns the address, with inherited plan order breaking equal volumes.
 * The surviving faces keep their cuts so adjoining solids still share reciprocal patches. */
export function joinSourceFragments(
	measured: readonly Fragment[],
	scopeByPlan: ReadonlyMap<string, string>,
	joint: ReadJoint
): Fragment[] {
	const bySource = Map.groupBy(measured, ({ plan, level, source }) =>
		encodeKey([scopeByPlan.get(plan) ?? plan, level, source])
	);
	const survivors = new Map<LatticeSolid, Fragment>();
	for (const group of bySource.values()) {
		if (group.length === 1) {
			survivors.set(group[0].solid, group[0]);
			continue;
		}
		const pieces = group.map((fragment) => readPiece(fragment, joint));
		const live = new Set(pieces);
		const owners = readFaceOwners(pieces);
		for (const piece of pieces.toSorted((a, b) => b.volume - a.volume)) {
			if (!live.delete(piece)) continue;
			for (
				let peers = readNeighbors(piece, live, owners);
				peers.length;
				peers = readNeighbors(piece, live, owners)
			) {
				let joined = false;
				for (const peer of peers) {
					if (!mergePiece(peer, piece, owners)) continue;
					live.delete(peer);
					joined = true;
				}
				if (!joined) break;
			}
			survivors.set(piece.fragment.solid, publish(piece));
		}
	}
	return measured.flatMap(({ solid }) => {
		const survivor = survivors.get(solid);
		return survivor ? [survivor] : [];
	});
}

/** Absorbs pieces below the publishable volume into face neighbors that touch the same bay.
 * Removing both copies of a shared face preserves the partition and its external patches. */
export function joinSmallFragments(measured: readonly Fragment[], joint: ReadJoint): Fragment[] {
	const minimum = spatialLatticeConfig.minimumSpatialVolumeM3;
	const volumes = measured.map(
		({ solid, volume }) => volume ?? solidVolume(solid, (id) => joint(id).position)
	);
	if (volumes.every((volume) => volume >= minimum)) return [...measured];

	const pieces = measured.map((fragment, i) =>
		readPiece({ ...fragment, volume: volumes[i] }, joint)
	);
	const live = new Set(pieces);
	const owners = readFaceOwners(pieces);
	for (const piece of pieces.toSorted((a, b) => a.volume - b.volume)) {
		if (!live.has(piece) || piece.volume >= minimum) continue;
		for (const peer of readNeighbors(piece, live, owners)) {
			if (
				piece.fragment.level !== peer.fragment.level ||
				!piece.plans.intersection(peer.plans).size
			)
				continue;
			if (!mergePiece(piece, peer, owners)) continue;
			live.delete(piece);
			break;
		}
	}
	return [...live].map((piece) => {
		const { solid, volume } = piece;
		if (volume < halfLiterM3)
			throw new RangeError(`Spatial solid ${solid.id} is smaller than half a liter`);
		return publish(piece);
	});
}
