/** Module: Composes surveyed terrain, underground works and dated volumes in world coordinates. */

export {
	/** Surveys a site, routes utilities around solids and publishes section geometry and passports. */ buildSubsurfaceSite,
	/** Addressed terrain, section window and underground works to survey. */ type SubsurfaceSiteSpec
} from './site';
export {
	/** A rectangular window in horizontal world coordinates. */ type PlanBounds
} from './section-plan';

export {
	/** Looks up the typed volumes attached to a module through its versioned register. */ readModuleVolumePassports,
	/** Publishes a new register and applies volume merge address changes to module bindings. */ createModuleVolumeRegister,
	/** A module-passports/1 register with typed volume attachments. */ type ModuleVolumeRegister
} from './module-volumes';

export {
	/** Derives volume records and shared-face adjacencies from occupied cells. */ readOccupiedVolumes,
	/** Derives face adjacency between cells of different occupied bodies. */ readOccupiedSharedFaces,
	/** Authored use and inventory by body address. */ type OccupiedVolumeUses
} from './occupied-volumes';

/** An excavated shaft beside a basement with a reserved opening and wall reveal. */
export type { LightWellSpec } from './light-wells';

/** Rebases surveyed strata while keeping groundwater at its absolute elevation. */
export { readSiteColumn } from './site-column';
