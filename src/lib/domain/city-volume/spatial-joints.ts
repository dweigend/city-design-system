import {
	displacement,
	dotProduct,
	measurePointSegmentDistance,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { planEdgeId } from '../terrain-grid';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import type { StructuralColumn } from './columns';
import { tiles } from './spatial-fields';
import type { Plane } from './spatial-polyhedron';
import type { LatticePoint } from './foundation';

const { intersectionTolerance: tolerance } = spatialLatticeConfig;
// Exact arithmetic: preserve the more constrained plan feature when contracting a cut.
const [interiorRank, edgeRank, cornerRank] = /* Exact arithmetic: ordered plan feature ranks. */ [
	0, 1, 2
];

export type SpatialJoint = LatticePoint &
	Readonly<{
		coordinate: Vec3;
		planRank: number;
		onLevel: boolean;
		boundaries: Set<Plane>;
	}>;

/** Tests a normalized joint against a bay boundary before interning or contracting it. */
export function liesOnBoundary(point: Vec3, { origin, normal }: Plane) {
	return Math.abs(dotProduct(normal, displacement(origin, point))) <= tolerance;
}

function addBoundaries(joint: SpatialJoint, point: Vec3, planes: readonly Plane[]) {
	for (const plane of planes) if (liesOnBoundary(point, plane)) joint.boundaries.add(plane);
}

type JointScope = Readonly<{ id: string; rank: number }>;

/** Resolves points on the column's addressed plan corners and edges before interning coordinates. */
export function readJointScope(column: StructuralColumn, normalize: (p: Vec3) => Vec3) {
	const corners = column.corners.map(({ id, position }) => {
		const [x, y] = normalize(position);
		return { position: [x, y] as Vec2, scope: { id: encodeKey(['corner', id]), rank: cornerRank } };
	});
	const sides = column.corners.map(({ id }, i) => {
		const j = (i + 1) % corners.length;
		return {
			from: corners[i].position,
			to: corners[j].position,
			scope: { id: encodeKey(['edge', planEdgeId(id, column.corners[j].id)]), rank: edgeRank }
		};
	});
	const interior = { id: encodeKey(['column', column.planCellId]), rank: interiorRank };
	return ([x, y]: Vec3): JointScope => {
		const corner = corners.find(({ position: [u, v] }) => Math.hypot(x - u, y - v) <= tolerance);
		if (corner) return corner.scope;
		const side = sides.find(
			({ from, to }) => measurePointSegmentDistance([x, y], from, to) <= tolerance
		);
		return side?.scope ?? interior;
	};
}

export function spatialJoints(denormalize: (p: Vec3) => Vec3, pitchLevels: number) {
	const buckets = new Map<string, { point: Vec3; joint: SpatialJoint }[]>();
	const nodes = new Map<string, SpatialJoint>();
	return {
		nodes,
		intern(point: Vec3, grounded: boolean, scope: JointScope, planes: readonly Plane[]) {
			const [x, y, z] = point.map((value) => Math.round(value / tolerance));
			if (![x, y, z].every((index) => Number.isSafeInteger(Math.abs(index) + 1)))
				throw new RangeError('Spatial joints lie outside the safe address range');
			const key = `${scope.id}/${[x, y, z].join(',')}`;
			const match = (key: string) =>
				buckets
					.get(key)
					?.find((entry) =>
						displacement(point, entry.point).every((delta) => Math.abs(delta) <= tolerance)
					);
			let entry = match(key);
			if (!entry)
				for (const tile of tiles([x - 1, y - 1, z - 1], [x + 1, y + 1, z + 1])) {
					entry = match(`${scope.id}/${tile.join(',')}`);
					if (entry) break;
				}
			if (entry) {
				addBoundaries(entry.joint, point, planes);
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
				coordinate: point,
				boundaries: new Set<Plane>(),
				planRank: scope.rank,
				onLevel: Math.abs(point[2] - Math.round(point[2] * pitchLevels) / pitchLevels) <= tolerance,
				...(grounded && { groundContact: true as const })
			});
			addBoundaries(joint, point, planes);
			const bucket = buckets.get(key) ?? [];
			bucket.push({ point, joint });
			buckets.set(key, bucket);
			nodes.set(id, joint);
			return joint;
		}
	};
}
