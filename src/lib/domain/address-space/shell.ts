import { required } from '../../core/invariant';
import { readEdgeIncidence } from '../../core/topology';

type JointIndex = ReadonlyMap<string, { index: number }>;

/** Reuses numeric edge storage while checking the closed shells of one address space. */
export function createShellReader(joints: JointIndex) {
	const width = joints.size;
	if (!Number.isSafeInteger(width * width)) return readShellFault;
	const edges = new Map<number, number>();
	const parents: number[] = [];
	const directions = /* Exact arithmetic: two orientations of each edge. */ 2;
	const paired = /* Exact arithmetic: encoded first incidences start at two. */ 0;
	function root(face: number) {
		while (parents[face] !== face) face = parents[face];
		return face;
	}
	return (faces: readonly (readonly string[])[]) => {
		if (!faces.length) return 'open-solid';
		edges.clear();
		parents.length = faces.length;
		let components = faces.length;
		let open = 0;
		for (let face = 0; face < faces.length; face++) {
			parents[face] = face;
			const loop = faces[face];
			let a = joints.get(loop[loop.length - 1])?.index;
			for (const id of loop) {
				const b = joints.get(id)?.index;
				if (a === undefined || b === undefined) return readShellFault(faces);
				const forward = a <= b;
				const key = forward ? a * width + b : b * width + a;
				const first = edges.get(key);
				if (first === undefined) {
					edges.set(key, (face + 1) * directions + Number(forward));
					open++;
				} else {
					const other = Math.floor(first / directions) - 1;
					if (
						first === paired ||
						other === face ||
						(first % directions === Number(forward) && a !== b)
					)
						return 'open-solid';
					edges.set(key, paired);
					open--;
					const from = root(face);
					const to = root(other);
					if (from !== to) {
						parents[from] = to;
						components--;
					}
				}
				a = b;
			}
		}
		if (open) return 'open-solid';
		if (components !== 1) return 'disconnected-shell';
	};
}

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
