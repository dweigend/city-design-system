import {
	bounds,
	isConvexCounterclockwise,
	measurePolygon,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import type { FacePatch } from '../../domain/address-space';
import type { Part } from '../../core/object';
import { required } from '../../core/invariant';
import { encodeKey } from '../../core/ref';
import { clipToOutline } from '../../domain/material';
import { readBodyPatchTriangles, type ModuleBody } from '../../domain/module-body';
import type { StructuralJoint, StructuralMember } from '../../domain/structure';
import { spanStock } from '../../domain/module-connection';
import { foundationDepthM } from '../../../config/architecture-structure';
import { bodyLoadJointId, type StructureSite } from './systems';

const tolerance = spanStock.toleranceM;
const xy = ([x, y]: Vec3): Vec2 => [x, y];

function readFloorSections(face: FacePatch) {
	const outline = face.loop.map(xy).reverse();
	if (isConvexCounterclockwise(outline)) return [outline];
	const points = new Map(face.vertices.map((vertex, index) => [vertex, face.loop[index]]));
	return face.triangles.map((triangle) =>
		triangle
			.toReversed()
			.map((vertex) => xy(required(points.get(vertex), 'ground triangle vertex')))
	);
}

/** Tests whether a body has a physical floor at the lattice datum. */
export function hasDatumFloor({ patches }: ModuleBody, datumZ: number) {
	return patches.some(
		({ normal, inset }) =>
			normal[2] < 0 && inset.every(([, , elevation]) => Math.abs(elevation - datumZ) <= tolerance)
	);
}

function readFoundationElevation(body: ModuleBody, datumZ: number) {
	const extent = required(bounds(body.patches.flatMap(({ inset }) => inset)), 'free body extent');
	const buried =
		extent.min[2] < datumZ - tolerance && Math.abs(extent.max[2] - datumZ) <= tolerance;
	return buried ? extent.min[2] : datumZ;
}

/** Reads the elevation in meters of a free body's floor at foundation level, if one survives.
 * The separate ground bearing also needs material overlap with the site. */
export function readFreeBodyFoundationFloor(body: ModuleBody, datumZ: number) {
	const elevation = readFoundationElevation(body, datumZ);
	if (hasDatumFloor(body, elevation)) return elevation;
}

export function createPhysicalLoadJoint(body: ModuleBody, elevationM?: number): StructuralJoint {
	const extent = bounds(body.patches.flatMap(({ inset }) => inset));
	if (!extent) throw new RangeError(`Free body ${body.id} has no extent`);
	const { min, max } = extent;
	return {
		id: bodyLoadJointId(body.id),
		position: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, elevationM ?? min[2]],
		support: 'free'
	};
}

function readGroundBearing(body: ModuleBody, { site }: StructureSite) {
	const datum = site.lattice.datumZ;
	const onDatum = ([, , z]: Vec3) => Math.abs(z - datum) <= tolerance;
	const foundationZ = readFoundationElevation(body, datum);
	const onFoundation = ([, , z]: Vec3) => Math.abs(z - foundationZ) <= tolerance;
	const ground = new Set(
		site.lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
	);
	const floors = site.space.cells.flatMap(({ groundJoints, faces }) =>
		groundJoints.some((joint) => ground.has(joint))
			? faces.filter(({ normal, loop }) => normal[2] < 0 && loop.every(onDatum))
			: []
	);
	const floorSections = floors.flatMap(readFloorSections);
	const sections = body.patches.flatMap((patch) =>
		patch.normal[2] < 0 && patch.inset.every(onFoundation) ? readBodyPatchTriangles(patch) : []
	);
	const contacts = sections.flatMap((section) =>
		floorSections.flatMap((floor) => {
			const polygon = clipToOutline(section.map(xy).reverse(), floor);
			const { area, centroid } = measurePolygon(polygon);
			return area > tolerance * tolerance && centroid ? [{ polygon, centroid, area }] : [];
		})
	);
	const largest = contacts.reduce<(typeof contacts)[number] | undefined>(
		(best, contact) => (!best || contact.area > best.area ? contact : best),
		undefined
	);
	if (!largest) return;
	const footings = contacts.map(({ polygon }, index): Part => ({
		id: encodeKey(['free-foundation', body.id, String(index)]),
		slot: 'foundation',
		shape: { kind: 'prism', polygon, base: foundationZ - foundationDepthM, top: foundationZ }
	}));
	return { point: [...largest.centroid, foundationZ] as Vec3, footings };
}

/** Resolves the grounded free-body joints before either system searches for roof seats. */
export function readGroundedFreeBodies(input: StructureSite) {
	return input.bodies.flatMap((body) => {
		if (body.physical?.free !== 'ground') return [];
		const bearing = readGroundBearing(body, input);
		if (!bearing) {
			if (input.reportUnsupportedFreeBodies) return [];
			throw new RangeError(`Free body ${body.id} has no ground contact on the site`);
		}
		const { point, footings } = bearing;
		const { max } = required(
			bounds(body.patches.flatMap(({ inset }) => inset)),
			'free body extent'
		);
		const [east, north, datumZ] = point;
		const joint: StructuralJoint = {
			id: bodyLoadJointId(body.id),
			position: [east, north, (datumZ + max[2]) / 2],
			support: 'free'
		};
		const ground: StructuralJoint = {
			id: encodeKey(['free-ground', body.id]),
			position: point,
			support: 'pinned'
		};
		const member: StructuralMember = {
			id: encodeKey(['free-bearing', body.id]),
			from: joint.id,
			to: ground.id,
			section: 'heavy',
			role: 'column'
		};
		return [{ body, joint, ground, member, footings }];
	});
}
