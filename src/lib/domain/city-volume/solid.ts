import type { Vec3 } from '../../core/geometry';
import { encodePair } from '../../core/ref';
import { fanAnchor } from './foundation-prism';

type Joint = Readonly<{ id: string; position: Vec3 }>;

/** One closed volume cell of a lattice. Faces are loops of joint IDs wound outward. */
export type LatticeSolid = Readonly<{
	id: string;
	bay: string;
	/** Columns touched by a solid that extends across its owner bay. */
	planCells?: readonly string[];
	faces: readonly (readonly string[])[];
}>;

/** Signed volume of consistently wound loops. A geometric fan anchor gives both sides of
 * a warped face the same triangulation, including both rings of a clamped prism. */
function signedVolume<T>(loops: readonly (readonly T[])[], position: (value: T) => Vec3) {
	const origin = position(loops[0][0]);
	let volume = 0;
	for (const loop of loops) {
		const start = fanAnchor(loop, position);
		const a = position(loop[start]);
		const ax = a[0] - origin[0],
			ay = a[1] - origin[1],
			az = a[2] - origin[2];
		let b = position(loop[(start + 1) % loop.length]);
		for (let i = 2; i < loop.length; i++) {
			const c = position(loop[(start + i) % loop.length]);
			const ux = b[0] - origin[0],
				uy = b[1] - origin[1],
				uz = b[2] - origin[2];
			const vx = c[0] - origin[0],
				vy = c[1] - origin[1],
				vz = c[2] - origin[2];
			volume +=
				(ax * (uy * vz - uz * vy) + ay * (uz * vx - ux * vz) + az * (ux * vy - uy * vx)) /
				/* Exact arithmetic: signed tetrahedron volume denominator. */ 6;
			b = c;
		}
	}
	return volume;
}

/** Face loops of two rings with matching corner order. */
export function prismFaces<T>(bottom: readonly T[], top: readonly T[]) {
	return [
		[...bottom].reverse(),
		top,
		...bottom.map((a, i) => {
			const j = (i + 1) % bottom.length;
			return [a, bottom[j], top[j], top[i]];
		})
	];
}

/** Removes collapsed edges and faces at terrain-clamped corners. */
export function cleanFaces<T extends Joint>(faces: readonly (readonly T[])[]) {
	const clean = [];
	for (const face of faces) {
		let remaining: T[] | undefined;
		let previous = face[face.length - 1];
		for (let i = 0; i < face.length; i++) {
			const joint = face[i];
			if (joint.id === previous.id) remaining ??= face.slice(0, i);
			else remaining?.push(joint);
			previous = joint;
		}
		const loop = remaining ?? face;
		if (loop.length >= 3) clean.push(loop);
	}
	return clean;
}

/** Closes a solid from faces that are already wound consistently, each edge traversed once in
 * each direction. Reverses every face when the winding points inward, so it works for warped
 * and non-convex cells alike. */
export function closeSolid(
	id: string,
	bay: string,
	faces: readonly (readonly Joint[])[],
	planCells?: readonly string[]
) {
	const inward = signedVolume(faces, ({ position }) => position) < 0;
	return woundSolid(id, bay, faces, inward, planCells);
}

function woundSolid(
	id: string,
	bay: string,
	faces: readonly (readonly Joint[])[],
	inward: boolean,
	planCells?: readonly string[]
) {
	const wound = faces.map((face) => {
		const ids = face.map((joint) => joint.id);
		return Object.freeze(inward ? ids.reverse() : ids);
	});
	return Object.freeze<LatticeSolid>({
		id,
		bay,
		faces: Object.freeze(wound),
		...(planCells && { planCells: Object.freeze([...planCells]) })
	});
}

/** Keeps the volume calculated to close a solid when publication preserves its face order. */
export function closeMeasuredSolid(id: string, bay: string, faces: readonly (readonly Joint[])[]) {
	const volume = signedVolume(faces, ({ position }) => position);
	const inward = volume < 0;
	return { solid: woundSolid(id, bay, faces, inward), volume: inward ? undefined : volume };
}

/** Signed volume in m³ of a closed, outward-wound solid. */
export function solidVolume(solid: LatticeSolid, position: (id: string) => Vec3) {
	return signedVolume(solid.faces, position);
}

/** Counts solid edges incident to more than two faces and edges with inconsistent winding. */
export function solidEdgeFaults(faces: LatticeSolid['faces']) {
	const edges = new Map<string, { count: number; balance: number }>();
	for (const face of faces) {
		for (const [i, a] of face.entries()) {
			const b = face[(i + 1) % face.length];
			const forward = a < b;
			const key = encodePair(a, b);
			let edge = edges.get(key);
			if (!edge)
				edges.set(
					key,
					(edge = {
						count: /* Exact arithmetic: initial edge incidences and winding balance. */ 0,
						balance: /* Exact arithmetic: initial edge incidences and winding balance. */ 0
					})
				);
			edge.count++;
			edge.balance += forward ? 1 : -1;
		}
	}
	let nonManifold = 0;
	let open = 0;
	for (const { count, balance } of edges.values()) {
		if (count > /* Exact arithmetic: two incident faces in a manifold. */ 2) nonManifold++;
		else if (
			count !== /* Exact arithmetic: two incident faces enclose an edge. */ 2 ||
			balance !== 0
		)
			open++;
	}
	return { nonManifold, open };
}
