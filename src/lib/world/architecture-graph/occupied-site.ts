import type { Op } from '../../core/dataflow';
import type { Part } from '../../core/object';
import { readModuleBodies, type Occupancy } from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import type { StructureSite } from '../architecture-structure';
import { readFoundedOccupancy, readFoundations } from './foundations';
type OccupiedSiteInput = Readonly<{
	site: ArchitectureSite;
	occupancy: Occupancy;
	belowGrade?: Occupancy;
}>;
type OccupiedSite = Readonly<{
	connectionSite: StructureSite;
	structureSite: StructureSite;
	occupancy: Occupancy;
	foundations: readonly Part[];
}>;

/** Builds the shared connection and structure views of an occupied architecture site. */
export function createOccupiedSite(
	{ site, occupancy: seed, belowGrade }: OccupiedSiteInput,
	bodies?: StructureSite['bodies']
): OccupiedSite {
	const occupancy = readFoundedOccupancy(site, seed, belowGrade);
	const moduleSite = { ...site, rights: site.rights ?? [] };
	const occupied = {
		site: moduleSite,
		occupancy,
		bodies: bodies ?? readModuleBodies(moduleSite, occupancy)
	};
	return {
		connectionSite: occupied,
		structureSite: occupied,
		occupancy,
		foundations: readFoundations(site, occupancy)
	};
}

// The pipeline composes existing addressed cells and occupancy before the connector and bearing ops.
/** Derives occupied module bodies once for connection and bearing operations. */
export const occupiedSiteOp = Object.freeze({
	id: 'occupied-site' as const,
	ports: {
		inputs: ['site', 'occupancy', 'belowGrade'],
		outputs: ['connectionSite', 'structureSite', 'occupancy', 'foundations']
	},
	version: '3',
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'belowGrade', kind: 'occupancy', optional: true }
		],
		outputs: [
			{ name: 'connectionSite', kind: 'connection-site' },
			{ name: 'structureSite', kind: 'structure-site' },
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'foundations', kind: 'parts' }
		]
	},
	run: (input) => ({ ok: true, value: createOccupiedSite(input) }),
	checkpoint: {
		save: ({ structureSite }) => structureSite.bodies,
		restore: (snapshot, input) => createOccupiedSite(input, snapshot as StructureSite['bodies'])
	}
} satisfies Op<OccupiedSiteInput, OccupiedSite, undefined>);
