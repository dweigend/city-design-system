import { bodyDefaults } from '../../../config/house';
import {
	crossProduct,
	displacement,
	dotProduct,
	interpolation,
	length,
	readLoopAreaVector,
	unitVector,
	type Vec3
} from '../../core/geometry';
import type { BodyPatch } from '../../domain/module-body';

type Ring = readonly Vec3[];
const tolerance = bodyDefaults.bodyCollisionToleranceM;

function withoutRepeatedVertices(points: Ring) {
	return points.filter(
		(point, index) =>
			length(displacement(points[(index + points.length - 1) % points.length], point)) > tolerance
	);
}

function partitionRing(ring: Ring, from: Vec3, to: Vec3, normal: Vec3) {
	const inward = unitVector(crossProduct(normal, displacement(from, to)));
	const offsets = ring.map((point) => {
		const distance = dotProduct(displacement(from, point), inward);
		return Math.abs(distance) <= tolerance ? 0 : distance;
	});
	const inside: Vec3[] = [];
	const outside: Vec3[] = [];
	for (const [index, point] of ring.entries()) {
		const offset = offsets[index];
		const nextIndex = (index + 1) % ring.length;
		const nextOffset = offsets[nextIndex];
		if (offset >= 0) inside.push(point);
		if (offset <= 0) outside.push(point);
		if (offset * nextOffset < 0) {
			const intersection = interpolation(point, ring[nextIndex], offset / (offset - nextOffset));
			inside.push(intersection);
			outside.push(intersection);
		}
	}
	return { inside: withoutRepeatedVertices(inside), outside: withoutRepeatedVertices(outside) };
}

function hasArea(ring: Ring) {
	return (
		ring.length >= /* Exact arithmetic: a polygon needs three vertices. */ 3 &&
		length(readLoopAreaVector(ring)) > tolerance ** 2
	);
}

export function readExposedStoryCap(patch: BodyPatch, coveredBy: BodyPatch): BodyPatch[] {
	let remainder = patch.inset;
	const neighbor = coveredBy.inset;
	const exposed: Ring[] = [];
	for (const [index, from] of neighbor.entries()) {
		if (!hasArea(remainder)) break;
		const { inside, outside } = partitionRing(
			remainder,
			from,
			neighbor[(index + 1) % neighbor.length],
			coveredBy.normal
		);
		if (hasArea(outside)) exposed.push(outside);
		remainder = inside;
	}
	return exposed.map((inset, index) => ({
		...patch,
		id: `${patch.id}/exposed-${index + 1}`,
		inset,
		loop: inset,
		triangles: [],
		trianglesM: [],
		holes: [],
		vertices: [],
		dockable: false
	}));
}
