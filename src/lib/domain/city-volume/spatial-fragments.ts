import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import type { Vec3 } from '../../core/geometry';
import { solidEdgeFaults, solidVolume, type closeMeasuredSolid, type LatticeSolid } from './solid';

const halfLiterM3 = /* Exact arithmetic: half a liter in cubic meters. */ 0.0005;
type Joint = Readonly<{ position: Vec3; ordinal: number }>;

type Piece = {
	solid: LatticeSolid;
	volume: number;
	faces: Map<string, readonly string[]>;
};

type FaceOwners = ReadonlyMap<string, { key: string; piece: Piece }[]>;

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
	peer.solid = Object.freeze({ ...peer.solid, faces: Object.freeze(loops) });
	for (const key of piece.faces.keys()) owners.get(key)?.push({ key, piece: peer });
	return true;
}

/** Absorbs pieces below the publishable volume into face neighbors in the same bay.
 * Removing both copies of a shared face preserves the partition and its external patches. */
export function joinSmallFragments(
	measured: readonly ReturnType<typeof closeMeasuredSolid>[],
	joint: (id: string) => Joint
): LatticeSolid[] {
	const minimum = spatialLatticeConfig.minimumSpatialVolumeM3;
	const volumes = measured.map(
		({ solid, volume }) => volume ?? solidVolume(solid, (id) => joint(id).position)
	);
	if (volumes.every((volume) => volume >= minimum)) return measured.map(({ solid }) => solid);

	const faceKey = (loop: readonly string[]) =>
		loop
			.map((id) => joint(id).ordinal)
			.sort((a, b) => a - b)
			.join(',');
	const pieces: Piece[] = measured.map(({ solid }, i) => ({
		solid,
		volume: volumes[i],
		faces: new Map(solid.faces.map((loop) => [faceKey(loop), loop]))
	}));
	const live = new Set(pieces);
	const owners = Map.groupBy(
		pieces.flatMap((piece) => [...piece.faces.keys()].map((key) => ({ key, piece }))),
		({ key }) => key
	);
	for (const piece of pieces.toSorted((a, b) => a.volume - b.volume)) {
		if (!live.has(piece) || piece.volume >= minimum) continue;
		if (readNeighbors(piece, live, owners).some((peer) => mergePiece(piece, peer, owners)))
			live.delete(piece);
	}
	return [...live].map(({ solid, volume }) => {
		if (volume < halfLiterM3)
			throw new RangeError(`Spatial solid ${solid.id} is smaller than half a liter`);
		return solid;
	});
}
