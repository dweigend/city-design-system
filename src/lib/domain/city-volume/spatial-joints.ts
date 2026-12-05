import {
	measureOffsetDot,
	measurePointSegmentDistance,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { planEdgeId } from '../terrain-grid';
import { spatialLatticeConfig } from '../../../config/spatial-lattice';
import type { StructuralColumn } from './columns';
import type { Plane } from './spatial-polyhedron';
import type { LatticePoint } from './foundation';

const { intersectionTolerance: tolerance } = spatialLatticeConfig;
// Exact arithmetic: preserve the more constrained plan feature when contracting a cut.
const [interiorRank, edgeRank, cornerRank] = /* Exact arithmetic: ordered plan feature ranks. */ [
	0, 1, 2
];

export type SpatialJoint = LatticePoint &
	Readonly<{
		ordinal: number;
		coordinate: Vec3;
		planRank: number;
		onLevel: boolean;
		boundaries: Plane[];
	}>;

/** Tests a normalized joint against a bay boundary before interning or contracting it. */
export function liesOnBoundary(point: Vec3, { origin, normal }: Plane) {
	return Math.abs(measureOffsetDot(normal, origin, point)) <= tolerance;
}

function addBoundaries(joint: SpatialJoint, point: Vec3, planes: readonly Plane[]) {
	for (const plane of planes)
		if (!joint.boundaries.includes(plane) && liesOnBoundary(point, plane))
			joint.boundaries.push(plane);
}

type JointScope = Readonly<{ id: string; rank: number }>;
type JointEntry = { point: Vec3; joint: SpatialJoint };
type JointHeights = Map<number, JointEntry[]>;
type JointColumns = Map<number, JointHeights>;
type JointRows = Map<number, JointColumns>;

function axisGap(value: number, min: number, max: number) {
	return value < min ? min - value : value - max;
}

/** Resolves points on the column's addressed plan corners and edges before interning coordinates. */
export function readJointScope(column: StructuralColumn, normalize: (p: Vec3) => Vec3) {
	const corners = column.corners.map(({ id, position }) => {
		const [x, y] = normalize(position);
		return { position: [x, y] as Vec2, scope: { id: encodeKey(['corner', id]), rank: cornerRank } };
	});
	const sides = column.corners.map(({ id }, i) => {
		const j = (i + 1) % corners.length;
		const from = corners[i].position;
		const to = corners[j].position;
		// The metric uses from + t * (to - from). Include its actual rounded
		// endpoint so that the fast bounds test cannot discard a matching side.
		const x = from[0] + (to[0] - from[0]);
		const y = from[1] + (to[1] - from[1]);
		return {
			from,
			to,
			minX: Math.min(from[0], x),
			maxX: Math.max(from[0], x),
			minY: Math.min(from[1], y),
			maxY: Math.max(from[1], y),
			scope: { id: encodeKey(['edge', planEdgeId(id, column.corners[j].id)]), rank: edgeRank }
		};
	});
	const interior = { id: encodeKey(['column', column.planCellId]), rank: interiorRank };
	return ([x, y]: Vec3): JointScope => {
		for (const { position, scope } of corners) {
			const dx = x - position[0];
			const dy = y - position[1];
			if (Math.abs(dx) <= tolerance && Math.abs(dy) <= tolerance && Math.hypot(dx, dy) <= tolerance)
				return scope;
		}
		const point: Vec2 = [x, y];
		for (const { from, to, scope, minX, maxX, minY, maxY } of sides) {
			if (axisGap(x, minX, maxX) > tolerance || axisGap(y, minY, maxY) > tolerance) continue;
			if (measurePointSegmentDistance(point, from, to) <= tolerance) return scope;
		}
		return interior;
	};
}

function readJoint(rows: JointRows, [x, y, z]: Vec3, point: Vec3) {
	const match = (bucket?: JointEntry[]) =>
		bucket?.find(
			({ point: other }) =>
				Math.abs(other[0] - point[0]) <= tolerance &&
				Math.abs(other[1] - point[1]) <= tolerance &&
				Math.abs(other[2] - point[2]) <= tolerance
		);
	// Prefer the same bucket, then search neighboring buckets in XYZ order.
	const exact = match(rows.get(x)?.get(y)?.get(z));
	if (exact) return exact;
	for (let u = x - 1; u <= x + 1; u++) {
		const columns = rows.get(u);
		if (!columns) continue;
		for (let v = y - 1; v <= y + 1; v++) {
			const heights = columns.get(v);
			if (!heights) continue;
			for (let w = z - 1; w <= z + 1; w++) {
				const entry = match(heights.get(w));
				if (entry) return entry;
			}
		}
	}
}

function addJoint(rows: JointRows, [x, y, z]: Vec3, entry: JointEntry) {
	let columns = rows.get(x);
	if (!columns) rows.set(x, (columns = new Map<number, JointHeights>()));
	let heights = columns.get(y);
	if (!heights) columns.set(y, (heights = new Map<number, JointEntry[]>()));
	let bucket = heights.get(z);
	if (!bucket) heights.set(z, (bucket = []));
	bucket.push(entry);
}

export function spatialJoints(denormalize: (p: Vec3) => Vec3, pitchLevels: number) {
	const scopes = new Map<string, JointRows>();
	const nodes = new Map<string, SpatialJoint>();
	function intern(point: Vec3, grounded: boolean, scope: JointScope, planes: readonly Plane[]) {
		const bucket: Vec3 = [
			Math.round(point[0] / tolerance),
			Math.round(point[1] / tolerance),
			Math.round(point[2] / tolerance)
		];
		if (!bucket.every((index) => Number.isSafeInteger(Math.abs(index) + 1)))
			throw new RangeError('Spatial joints lie outside the safe address range');
		let rows = scopes.get(scope.id);
		if (!rows) scopes.set(scope.id, (rows = new Map<number, JointColumns>()));
		const entry = readJoint(rows, bucket, point);
		if (entry) {
			addBoundaries(entry.joint, point, planes);
			if (grounded && !entry.joint.groundContact) {
				entry.joint = { ...entry.joint, groundContact: true };
				nodes.set(entry.joint.id, entry.joint);
			}
			return entry;
		}
		const id = `space/vertex/${scope.id}/${bucket.join(',')}`;
		const joint: SpatialJoint = {
			id,
			ordinal: nodes.get(id)?.ordinal ?? nodes.size,
			position: Object.freeze(denormalize(point)),
			coordinate: point,
			boundaries: [],
			planRank: scope.rank,
			onLevel: Math.abs(point[2] - Math.round(point[2] * pitchLevels) / pitchLevels) <= tolerance,
			groundContact: grounded ? true : undefined
		};
		addBoundaries(joint, point, planes);
		const added = { point, joint };
		addJoint(rows, bucket, added);
		nodes.set(id, joint);
		return added;
	}
	return {
		nodes,
		intern(point: Vec3, grounded: boolean, scope: JointScope, planes: readonly Plane[]) {
			return intern(point, grounded, scope, planes).joint;
		},
		readBoundary(ground: Plane, scope: (point: Vec3) => JointScope, planes: readonly Plane[]) {
			const exact = new Map<Vec3, JointEntry>();
			return (point: Vec3) => {
				const known = exact.get(point);
				if (known) return known.joint;
				const entry = intern(point, liesOnBoundary(point, ground), scope(point), planes);
				// Matching a neighbor bucket can change as new joints are added. The original
				// coordinate already owns a slot in its preferred bucket.
				if (entry.point === point) exact.set(point, entry);
				return entry.joint;
			};
		}
	};
}
