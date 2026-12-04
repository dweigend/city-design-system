import { required } from '../../core/invariant';
import { readEdgeIncidence } from '../../core/topology';

/** Checks that one shell joins every face through paired, oppositely wound edges. */
export function readShellFault(faces: readonly (readonly string[])[]) {
	if (!faces.length) return 'open-solid';
	const rings = faces.map((vertexIds, index) => ({ id: String(index), vertexIds }));
	const adjacent = new Map(rings.map(({ id }) => [id, [] as string[]]));
	try {
		for (const { faceId, opposite } of readEdgeIncidence(rings)) {
			if (!opposite?.reversed) return 'open-solid';
			required(adjacent.get(faceId), 'first solid face').push(opposite.id);
			required(adjacent.get(opposite.id), 'opposite solid face').push(faceId);
		}
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return 'open-solid';
	}
	const visited = new Set([rings[0].id]);
	for (const face of visited)
		for (const neighbor of required(adjacent.get(face), 'visited solid face'))
			visited.add(neighbor);
	if (visited.size !== faces.length) return 'disconnected-shell';
}
