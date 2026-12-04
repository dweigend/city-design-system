import { defaults } from '../../../config/module-study';
import type { Occupancy } from '../../../lib/domain/module-body';
import type { ConnectionSpec } from '../../../lib/domain/module-connection';
import {
	createOccupiedSite,
	growAlongAxisOp,
	type OccupancyEdits
} from '../../../lib/world/architecture-graph';
import type { ArchitectureSite } from '../../../lib/world/architecture-site';
import { runStudy, type StudyView } from './projection';

/** Runs the canonical growth node and shares its occupied bodies with the projection. */
export function readCanonicalOccupied(
	site: ArchitectureSite,
	occupancy: Occupancy,
	edits: OccupancyEdits,
	steps: number
) {
	const grown = growAlongAxisOp.run(
		{ site, occupancy, edits },
		{ steps, branchStoreys: defaults.growthBranchStoreys }
	);
	return grown.ok ? createOccupiedSite({ site, occupancy: grown.value }) : undefined;
}

/** Runs the canonical downstream operations on the already prepared bodies. */
export function runOccupiedStudy(
	{ occupancy, structureSite }: NonNullable<ReturnType<typeof readCanonicalOccupied>>,
	placed: readonly ConnectionSpec[],
	view: Pick<StudyView, 'system' | 'suggestions'>
) {
	return { ...runStudy(structureSite, { placed }, view), occupancy, bodies: structureSite.bodies };
}
