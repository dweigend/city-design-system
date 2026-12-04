import type { CameraRay } from '../../../lib/scene/stage';
import { readOccupiedCell } from '../../../lib/scene/sandbox-interaction';
import { projectStructure } from '../../../lib/scene/structure-projection';
import { resolveSurfaces, type Drawable, type SurfaceAssignment } from '../../../lib/scene/surface';
import type { Parcel } from '../../../lib/domain/cell-space';
import { defaults } from '../../../config/module-study';
import { createModuleObject } from './parts';
import { createModuleFrame } from './frame';
import { readConnectors, readGrowthBays, readModules, type Bay, type ModuleGrid } from './study';

const surfaces = {
	plinth: { color: '--model-ground', finish: 'matte' },
	module: { color: '--model-white', finish: 'matte', preserveColor: true },
	unsupported: { color: '--model-red', finish: 'matte', preserveColor: true },
	ghost: { color: '--model-acrylic', finish: 'glass' },
	collar: { color: '--model-orange', finish: 'matte', preserveColor: true },
	slab: { color: '--model-blue', finish: 'matte', preserveColor: true },
	gangway: { color: '--model-cork', finish: 'matte', preserveColor: true }
} as const satisfies SurfaceAssignment;

/** Frame, plinth, modules, growth bays and connectors of the current occupancy. */
export function projectModuleStudy(
	grid: ModuleGrid,
	parcel: Parcel,
	occupied: ReadonlySet<string>
): Drawable[] {
	const object = createModuleObject(grid, {
		parcel,
		modules: readModules(grid, occupied),
		growth: readGrowthBays(grid, occupied),
		connectors: readConnectors(grid, occupied)
	});
	const parts = resolveSurfaces(object, surfaces).map((part) =>
		part.id.startsWith('ghost/') ? { ...part, fillAlpha: defaults.ghostOpacity } : part
	);
	const frame = projectStructure(createModuleFrame(grid, occupied), {
		supportPlacement: 'above-ground'
	});
	return [...frame, ...parts];
}

/** The nearest module or growth bay along a camera ray, measured on whole bay volumes. */
export function pickBay(
	grid: ModuleGrid,
	occupied: ReadonlySet<string>,
	ray: CameraRay
): Bay | undefined {
	const targets = [
		...readModules(grid, occupied),
		...readGrowthBays(grid, occupied)
	] as readonly Bay[];
	let nearest = Infinity;
	let found: Bay | undefined;
	for (const bay of targets) {
		const cell = {
			id: bay.cellId,
			role: 'wing',
			fromStorey: bay.storey,
			toStorey: bay.storey + 1
		} as const;
		const hit = readOccupiedCell(grid.space, [cell], ray, nearest);
		if (hit) {
			nearest = hit.distance;
			found = { cellId: bay.cellId, storey: bay.storey };
		}
	}
	return found;
}
