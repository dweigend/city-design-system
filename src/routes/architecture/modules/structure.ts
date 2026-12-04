import { createCatalog } from '../../../lib/core/catalog';
import { runGravity } from '../../../lib/domain/structure';
import type { FittedConnection } from '../../../lib/domain/module-connection';
import { frame } from './frame';
import { stack } from './stack';
import type { StructuralSystem, StructureSite } from './systems';

export type { BearingLayout, StructuralSystem, StructureSite } from './systems';

/** Structural systems on the same layout of modules. */
export const structuralSystems = createCatalog<StructuralSystem>({ rows: [frame, stack] });

/** Lays out and resolves one system, routes the cell loads with `runGravity` and names the
 * modules whose load does not reach a support. */
export function readLoadPath(
	systemId: string,
	site: StructureSite,
	connections: readonly FittedConnection[]
) {
	const system = structuralSystems.get(systemId);
	const layout = system.layout(site);
	const { graph, loads } = system.resolve(layout, connections, site);
	const gravity = runGravity(graph, loads);
	const loose = new Set(gravity.unsupported);
	const unsupported = new Set(
		[...layout.cellJoints].flatMap(([cell, joints]) =>
			joints.some((joint) => loose.has(joint)) ? [site.occupancy.get(cell) as string] : []
		)
	);
	return { system: system.id, graph, loads, gravity, unsupported };
}
