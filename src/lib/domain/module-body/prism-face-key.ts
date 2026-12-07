import { encodeKey } from '../../core/ref';
import type { BodyPatch } from './body';

function canonicalCycle(edges: readonly string[]) {
	return edges.map((_, i) => encodeKey([...edges.slice(i), ...edges.slice(0, i)])).sort()[0];
}

/** Keeps the author and oriented boundary provenance independent of vertex coordinates. */
export function prismRemnantKey(patch: BodyPatch, cut: string, edgeCount: number) {
	const source = patch.physical?.source ?? patch.id;
	const outer =
		patch.physical?.outerCycle ??
		canonicalCycle(
			patch.vertices.map((from, i) =>
				encodeKey([source, from, patch.vertices[(i + 1) % patch.vertices.length]])
			)
		);
	const hole = canonicalCycle(
		Array.from({ length: edgeCount }, (_, i) => encodeKey([cut, 'cutter-edge', String(i)]))
	);
	const holes = [...(patch.physical?.holeCycles ?? []), hole].sort();
	return {
		id: encodeKey([source, cut, outer, ...holes]),
		source,
		outerCycle: outer,
		holeCycles: holes
	};
}
