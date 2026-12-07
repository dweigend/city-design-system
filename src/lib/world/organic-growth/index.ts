/** Module: Places branching forms, colonizes built surfaces and advances addressed organic work. */

export {
	/** Places a branch graph on terrain and steers or prunes roots around solid works. */ buildWorldVegetation,
	/** Places roots and shoots without meshing them. */ readWorldVegetation,
	/** Validates authored plant dimensions, position and soil limits. */ validateVegetationSpec,
	/** Plant rule, world plan location and optional minimum clearance. */ type VegetationSpec
} from './vegetation';
/** Planar building face, openings, anchor positions and environmental weights. */
export type { ColonizationFace } from './colonization';
export {
	/** Shares a step budget across seeded roof and facade surface colonies. */ buildWorldColonization,
	/** Advances roof and facade colonies using a portable work snapshot. */ advanceWorldColonization,
	/** Portable active face and completed patches. */ type ColonizationWork
} from './colonization-work';
export {
	/** Sizes and seats a downward load path ending in competent rock. */ buildRootDown,
	/** Validates a root seat and its tributary feeder loads before execution. */ validateRootSeat,
	/** Elevated load point and optional upper tributary seats. */ type RootSeat
} from './root-core';
export {
	/** Splits a vacant cell along its longest axis into two addressed daughters. */ buildDivideTissue,
	/** Validates the tissue split ratio parameter. */ validateTissueRatio,
	/** Validates one tissue frontier cell's bounds and vacancy state. */ validateGrowthCell,
	/** Places one ranked sprout at the golden angle about its core. */ buildSproutSpiral,
	/** Validates phyllotaxis sprout radius and vertical rise dimensions. */ validateSproutDimensions,
	/** Validates one spiral sprout core position and rank. */ validateSproutSite,
	/** Grows an exposed shoot upward and sunward when it clears obstructions. */ buildReachForLight,
	/** Validates the phototropic shoot reach length parameter. */ validateReachLength,
	/** Validates one light-site frontier entry's vectors, exposure and vacancy. */ validateLightSite,
	/** Bounded vacant frontier cell with stable identity. */ type GrowthCell,
	/** Core position and rank in one sprout sequence. */ type SproutSite,
	/** Vacant frontier site with a sunlight direction and exposure. */ type LightSite
} from './forms';
export {
	/** Finds a clearance-checked path from a source to a compatible sink. */ buildForageNetwork,
	/** Validates forage clearance and sink entries before budget slicing. */ validateForageParams,
	/** Validates one forage endpoint's service class and 3D position. */ validateForageSite,
	/** Addressed root or utility endpoint carrying its service class. */ type ForageSite
} from './forage';
export {
	/** Recovers stock or consumes reserve to add an addressed volume with its audit trail. */ buildDigestAndFruit,
	/** Validates a digest reclaim or fruit task before frontier execution. */ validateDigestTask,
	/** A reclaim or fruit intervention on the frontier. */ type DigestTask,
	/** Passport register and recovered material and nutrient reserve. */ type DigestState
} from './digest';
export {
	/** Gives longer-vacant frontier cells priority while retaining equal-age input order. */ readRelayVacancy,
	/** Scores exposure-weighted light incident on a surface. */ readClaimSunlight,
	/** Applies a material and nutrient reserve credit or withdrawal. */ readBankExchange,
	/** Ranks sink catchments by metric distance and stable address. */ readDivideCatchment,
	/** Binds work budget to the material and nutrient reserve that can fund it. */ readPulseReserve
} from './drivers';
