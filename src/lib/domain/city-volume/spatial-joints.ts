import { displacement, type Vec3 } from '../../core/geometry';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import type { StructuralColumn } from './columns';
import { tiles } from './spatial-fields';
import type { LatticePoint } from './foundation';

const { intersectionTolerance: tolerance } = spatialLatticeConfig;

/** Shares joints within each component of the addressed plan. Coincident parcels with
 * independent corner addresses remain independent even at an identical world position. */
export function planScopes(columns: readonly StructuralColumn[]) {
	const byCorner = Map.groupBy(
		columns.flatMap((column) => column.corners.map(({ id }) => ({ id, column }))),
		({ id }) => id
	);
	const scopes = new Map<string, number>();
	const visitedCorners = new Set<string>();
	for (const [scope, root] of columns.entries()) {
		if (scopes.has(root.planCellId)) continue;
		const queue = [root];
		scopes.set(root.planCellId, scope);
		for (const column of queue)
			for (const { id } of column.corners) {
				if (visitedCorners.has(id)) continue;
				visitedCorners.add(id);
				for (const { column: next } of byCorner.get(id) ?? []) {
					if (scopes.has(next.planCellId)) continue;
					scopes.set(next.planCellId, scope);
					queue.push(next);
				}
			}
	}
	return scopes;
}

export function spatialJoints(denormalize: (p: Vec3) => Vec3) {
	const buckets = new Map<string, { point: Vec3; joint: LatticePoint }[]>();
	const nodes = new Map<string, LatticePoint>();
	return {
		nodes,
		intern(point: Vec3, grounded: boolean, scope: number) {
			const [x, y, z] = point.map((value) => Math.round(value / tolerance));
			if (![x, y, z].every((index) => Number.isSafeInteger(Math.abs(index) + 1)))
				throw new RangeError('Spatial joints lie outside the safe address range');
			const key = `${scope}/${[x, y, z].join(',')}`;
			const match = (key: string) =>
				buckets
					.get(key)
					?.find((entry) =>
						displacement(point, entry.point).every((delta) => Math.abs(delta) <= tolerance)
					);
			let entry = match(key);
			if (!entry)
				for (const tile of tiles([x - 1, y - 1, z - 1], [x + 1, y + 1, z + 1])) {
					entry = match(`${scope}/${tile.join(',')}`);
					if (entry) break;
				}
			if (entry) {
				if (grounded && !entry.joint.groundContact) {
					entry.joint = Object.freeze({ ...entry.joint, groundContact: true });
					nodes.set(entry.joint.id, entry.joint);
				}
				return entry.joint;
			}
			const id = `space/vertex/${key}`;
			const joint = Object.freeze({
				id,
				position: Object.freeze(denormalize(point)),
				...(grounded && { groundContact: true as const })
			});
			const bucket = buckets.get(key) ?? [];
			bucket.push({ point, joint });
			buckets.set(key, bucket);
			nodes.set(id, joint);
			return joint;
		}
	};
}
