import { hasLocalBodyFrame, moduleOccupancy, type SinkSolid } from '../../domain/module-body';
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
		state.bodies.filter((body) => body.inserted || hasLocalBodyFrame(body)).map(({ id }) => id)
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
