import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { squareSegment } from '../../core/mesh';
import { readMemberSection, type MemberGraph } from '../../domain/structure';
import { moduleOccupancy, type SinkSolid } from '../../domain/module-body';
import type { StructureSite } from '../architecture-structure';
import { readBodyMaterials, type BodyMaterials } from './body-materials';
import { boundSolid, solidsOverlap } from './solid-clearance';

/** Check final material after all cuts, then check the occupied slots and parcels it crosses. */
export function readPlacementConflict(
	site: StructureSite,
	state: BodyMaterials,
	attachments: readonly SinkSolid[]
) {
	const changed = new Set(
		state.bodies
			.filter((body) => body.inserted || body.placement || body.physical?.free)
			.map(({ id }) => id)
	);
	if (!changed.size) return;
	const solids = [...readBodyMaterials(state), ...attachments].map(({ body, facesM }) => ({
		body,
		...boundSolid(facesM)
	}));
	const posed = solids.filter(({ body }) => changed.has(body));
	for (const first of posed) {
		for (const second of solids) {
			if (first.body === second.body || !solidsOverlap(first, second)) continue;
			const [a, b] = [first.body, second.body].sort();
			return `Final bodies ${a} and ${b} overlap`;
		}
	}
	const slots = site.site.space.cells.map(({ id, faces }) => ({
		id,
		owner: site.occupancy.get(id),
		...boundSolid(faces.map(({ loop }) => loop))
	}));
	for (const body of state.bodies) {
		if (!changed.has(body.id)) continue;
		const crossed = new Set(body.cells);
		for (const solid of posed.filter(({ body: id }) => id === body.id)) {
			for (const slot of slots) {
				if (crossed.has(slot.id) || !solidsOverlap(solid, slot)) continue;
				if (slot.owner && slot.owner !== body.id && !body.insertHosts?.includes(slot.owner))
					return `Body ${body.id} crosses slot ${slot.id} owned by ${slot.owner}`;
				crossed.add(slot.id);
			}
		}
		if (!moduleOccupancy.hasBuildingRights(site.site, crossed))
			return `Missing building rights in slots crossed by ${body.id}`;
	}
}

/** Checks added material against the selected lattice, excluding the existing occupied infill. */
export function readFrameConflict(
	lattice: StructureSite['site']['lattice'],
	graph: MemberGraph,
	material: readonly SinkSolid[]
) {
	if (!material.length) return;
	// Fitted seat links route internal body forces. The lattice edges are the physical frame.
	const latticeEdges = new Set(lattice.edges.map(({ id }) => id));
	const joints = new Map(graph.joints.map(({ id, position }) => [id, position]));
	const solids = material.map(({ body, facesM }) => ({ body, ...boundSolid(facesM) }));
	for (const { id, from, to, section } of graph.members) {
		if (!latticeEdges.has(id)) continue;
		const { positions, indices } = squareSegment(
			required(joints.get(from), 'frame joint'),
			required(joints.get(to), 'frame joint'),
			readMemberSection(graph, section).widthM
		);
		const triangleSize = /* Exact arithmetic: a triangle has three vertices. */ 3;
		const coordinates = /* Exact arithmetic: XYZ components in a mesh vertex. */ 3;
		const point = (index: number): Vec3 => {
			const offset = index * coordinates;
			return [positions[offset], positions[offset + 1], positions[offset + 2]];
		};
		const faces: Vec3[][] = [];
		for (let i = 0; i < indices.length; i += triangleSize)
			faces.push(indices.slice(i, i + triangleSize).map(point));
		const frame = boundSolid(faces);
		const conflict = solids.find((solid) => solidsOverlap(solid, frame));
		if (conflict) return `Final body ${conflict.body} overlaps frame member ${id}`;
	}
}
