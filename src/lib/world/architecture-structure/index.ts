/** Module: Lays out module bearings and resolves their gravity load paths. */

import { defaults } from '../../../config/architecture-structure';
import { createCatalog } from '../../core/catalog';
import type { Occupancy } from '../../domain/module-body';
import type { FittedConnection } from '../../domain/module-connection';
import { runGravity, readSupportForceBalance, type GravityResult } from '../../domain/structure';
import { readSupplementedLoadCase } from './bearing-case';
import { readCombinedLoads, type DeadLoad } from './dead-loads';
import { frame } from './frame';
import { stack } from './stack';
import {
	bodyLoadJointId,
	type BearingLayout,
	type StructuralLoadCase,
	type StructuralSystem,
	type StructureSite
} from './systems';

/** Adds authored span and body bearings to a resolved case. */
export { readSupplementedLoadCase } from './bearing-case';
/** Reads the physical square-section solids of the selected lattice. */
export { readLatticeBarSolids } from './frame-material';
/** Reads the elevation in meters of a free body's floor at foundation level, if present. */
export { readFreeBodyFoundationFloor } from './physical-ground';
/** An added force in kN with a body and optional face address. */
export type { DeadLoad } from './dead-loads';
export {
	/** The six visible frame types in vocabulary order. */
	frameBarTypes,
	/** Starts an ordered, build-local traversal of independently fitted frame targets. */
	createFrameBarReader,
	/** Emits visible frame segments and gives matching bearing members precedence. */
	readFrameBars,
	/** Publishes world-meter segments of the resolved bearing frame. */
	readStructureBars,
	/** A single visible segment in world meters. */
	type FrameBar,
	/** A visible part on a resolved body target. */
	type FrameBarPart
} from './frame-bars';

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
	readFittedGroundPatch,
	/** Finds the first coincident material contact on a floor and its candidate roofs. */
	readCoincidentRoofContact,
	/** Indexes the roof patches of the candidate supporting bodies. */
	readBearingRoofs
} from './bearing-contacts';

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

/** Resolves bearings, routes gravity and reports unsupported bodies. Dead loads are downward
 * kN. Body loads split across the body's distinct load joints, and face loads use their cell
 * when addressed. Unknown bodies, faces or bearing paths throw RangeError. Results are detached. */
export function readLoadPath(
	systemId: string,
	site: StructureSite,
	connections: readonly FittedConnection[],
	deadLoads: readonly DeadLoad[] = []
) {
	const layout = structuralSystems.layoutBearings(systemId, site);
	const base = structuralSystems.resolveStructure(systemId, layout, connections, site);
	const supplemented = readSupplementedLoadCase(site, layout, base);
	if (!supplemented.ok) throw new RangeError(supplemented.message);
	return {
		system: systemId,
		...readLoadedStructure(supplemented.value.loadCase, layout, site, deadLoads)
	};
}

/** Adds dead loads and runs gravity on a resolved bearing case. A caller that reads the
 * bearings before creating dress geometry can reuse the same case here. */
export function readLoadedStructure(
	{ graph, loads: nominalLoads, transfers }: StructuralLoadCase,
	layout: BearingLayout,
	site: StructureSite,
	deadLoads: readonly DeadLoad[] = []
) {
	const loads = readCombinedLoads(nominalLoads, deadLoads, site, layout);
	const gravity = runGravity(graph, loads, transfers);
	return {
		graph,
		loads,
		gravity,
		unsupported: new Set([
			...readUnsupportedModules(layout, site.occupancy, gravity),
			...readUnsupportedFreeBodies(site, layout, gravity)
		])
	};
}

function readUnsupportedFreeBodies(
	site: StructureSite,
	layout: BearingLayout,
	gravity: GravityResult
) {
	if (!site.reportUnsupportedFreeBodies) return [];
	const loose = new Set(gravity.unsupported);
	return site.bodies.flatMap(({ id, physical }) =>
		physical?.free &&
		(layout.bodyJoints?.get(id) ?? [bodyLoadJointId(id)]).some((joint) => loose.has(joint))
			? [id]
			: []
	);
}

/** The statics checks exposed by a built house. */
export type StructuralChecks = Readonly<{
	unsupportedBodies: readonly string[];
	forceBalance: ReturnType<typeof readSupportForceBalance>;
}>;

/** Reads unsupported bodies in load-layout order and conservation against support reactions. */
export function readStructuralChecks({
	unsupported,
	gravity
}: Pick<ReturnType<typeof readLoadPath>, 'unsupported' | 'gravity'>): StructuralChecks {
	return { unsupportedBodies: [...unsupported], forceBalance: readSupportForceBalance(gravity) };
}

/** A bearing for an independent body, including its world contacts. */
export type { PhysicalBearing } from './systems';

/** Thickness of a compact footing beneath a body or member, in meters. */
export { foundationDepthM } from '../../../config/architecture-structure';
/** Nominal downward load in kN per cubic meter of built material. */
export const nominalMaterialLoadKNM3 = defaults.freeBodyLoadKNM3;

export {
	/** Integrates occupied body volumes over city bay elevations to give coarse column loads in kN. */
	readHouseBandLoads,
	/** Distributes the band loads in kN to the top joints of each included lattice bay. */
	readHouseOccupancyLoads
} from './occupancy-loads';
