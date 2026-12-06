import { graphDefaults } from '$lib/world/architecture-graph';
import type { ModuleBody, Occupancy } from '../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../lib/domain/module-connection';
import {
	createOccupiedSite,
	growAlongAxisOp,
	type GrowthParameters,
	type OccupancyEdits
} from '../../../lib/world/architecture-graph';
import type { ArchitectureSite } from '../../../lib/world/architecture-site';
import { runStudy, type StudyView } from './projection';

const bodySnapshots = new WeakMap<readonly ModuleBody[], readonly ModuleBody[]>();

function freezeBodyData(value: unknown) {
	if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
	Object.freeze(value);
	for (const child of Object.values(value)) freezeBodyData(child);
}

function readBodySnapshot(bodies: readonly ModuleBody[]) {
	const prior = bodySnapshots.get(bodies);
	if (prior) return prior;
	// Body patches can borrow arrays from the address space. Freeze a detached copy once.
	const snapshot = structuredClone(bodies);
	freezeBodyData(snapshot);
	bodySnapshots.set(bodies, snapshot);
	return snapshot;
}

/** Runs canonical growth and shares its occupied bodies with the projection. The caller can
 * supply bodies from the same site when growth, edits and basements leave occupancy intact. */
export function readCanonicalOccupied(
	site: ArchitectureSite,
	occupancy: Occupancy,
	edits: OccupancyEdits,
	steps: number,
	presetBodies?: readonly ModuleBody[],
	growth: Omit<GrowthParameters, 'steps'> = { branchStoreys: graphDefaults.growthBranchStoreys }
) {
	const grown = growAlongAxisOp.run({ site, occupancy, edits }, { ...growth, steps });
	return grown.ok ? createOccupiedSite({ site, occupancy: grown.value }, presetBodies) : undefined;
}

/** Runs the canonical downstream operations on the already prepared bodies. */
export function runOccupiedStudy(
	{ occupancy, structureSite }: NonNullable<ReturnType<typeof readCanonicalOccupied>>,
	placed: readonly ConnectionSpec[],
	view: Pick<StudyView, 'system' | 'suggestions'>
) {
	const bodies = readBodySnapshot(structureSite.bodies);
	const result = runStudy({ ...structureSite, bodies }, { placed: structuredClone(placed) }, view);
	return {
		...result,
		occupancy: new Map(occupancy),
		foundations: structuredClone(result.foundations),
		bodies
	};
}
