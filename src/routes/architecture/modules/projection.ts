import { projectStructure } from '../../../lib/scene/structure-projection';
import { moduleStudySurfaces } from '../../../lib/scene/architecture-projection';
import { resolveSurfaces, type Drawable } from '../../../lib/scene/surface';
import type { Parcel } from '../../../lib/domain/cell-space';
import { defaults } from '../../../config/module-study';
import { createModuleObject } from './parts';
import { createModuleFrame } from './frame';
import { readConnectors, readGrowthBays, readModules, type ModuleGrid } from './study';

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
	const parts = resolveSurfaces(object, moduleStudySurfaces).map((part) =>
		part.id.startsWith('ghost/') ? { ...part, fillAlpha: defaults.ghostOpacity } : part
	);
	const frame = projectStructure(createModuleFrame(grid, occupied), {
		supportPlacement: 'above-ground'
	});
	return [...frame, ...parts];
}
