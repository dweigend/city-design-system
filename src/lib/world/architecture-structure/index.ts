/** Module: Lays out module bearings and resolves their gravity load paths. */

import { createCatalog } from '../../core/catalog';
import type { Occupancy } from '../../domain/module-body';
import type { FittedConnection } from '../../domain/module-connection';
import { runGravity, type GravityResult } from '../../domain/structure';
import { frame } from './frame';

import { stack } from './stack';
import type { BearingLayout, StructuralSystem, StructureSite } from './systems';

export type {
	/** Structural members, joints and occupied-cell load points before connection fitting. */
	BearingLayout,
	/** Explicit bearing between paired side sockets. */
	DockBearing,
	/** Resolved final sockets and their measured attachment point. */
	ResolvedDockBearing,
	/** Resolved member graph, cell loads and any directed transfers. */
	StructuralLoadCase,
	/** A registered way module loads reach the ground. */
	StructuralSystem,
	/** Addressed lattice, occupation and bodies on which a system operates. */
	StructureSite
} from './systems';

export {
	/** Measures the fitted ground contact of a posed body. */ readFittedGroundContact,
	/** Finds the actual floor carrying a posed body at its nominal ground seat. */
	readFittedGroundPatch
} from './frame-bearings';

const catalog = createCatalog<StructuralSystem>({ rows: [frame, stack] });

/** Structural systems in display order, with operations for preparing their load cases. */
export const structuralSystems = Object.freeze({
	...catalog,
	/** Places the registered system's bearings for the occupied cells. */
	layoutBearings(systemId: string, site: StructureSite): BearingLayout {
		return catalog.get(systemId).layout(site);
	},
	/** Builds the load case from a bearing layout and the fitted load-carrying connections. */
	resolveStructure(
		systemId: string,
		layout: BearingLayout,
		connections: readonly FittedConnection[],
		site: StructureSite
	) {
		return catalog.get(systemId).resolve(layout, connections, site);
	}
});

/** Finds bodies with an occupied cell whose bearing cannot reach a support. */
export function readUnsupportedModules(
	layout: BearingLayout,
	occupancy: Occupancy,
	gravity: GravityResult
): ReadonlySet<string> {
	const loose = new Set(gravity.unsupported);
	const unsupported = new Set<string>();
	for (const [cell, joints] of layout.cellJoints) {
		const module = occupancy.get(cell);
		if (module !== undefined && joints.some((joint) => loose.has(joint))) unsupported.add(module);
	}
	return unsupported;
}

/** Resolves a system, routes its cell loads and reports bodies with unsupported bearings. */
export function readLoadPath(
	systemId: string,
	site: StructureSite,
	connections: readonly FittedConnection[]
) {
	const layout = structuralSystems.layoutBearings(systemId, site);
	const { graph, loads, transfers } = structuralSystems.resolveStructure(
		systemId,
		layout,
		connections,
		site
	);
	const gravity = runGravity(graph, loads, transfers);
	return {
		system: systemId,
		graph,
		loads,
		gravity,
		unsupported: readUnsupportedModules(layout, site.occupancy, gravity)
	};
}

/** A named bearing for an independent body, including its world contacts. */
export type { PhysicalBearing } from './systems';
