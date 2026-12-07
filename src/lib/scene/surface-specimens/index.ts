/** Module: Builds and projects the material sample board and library body. */
/** Builds upright wall samples and horizontal ground samples with stands. */
export { createSampleBoard } from './board';
/** Builds the two-volume library and clads its walls with a shared pattern frame. */
export { createSampleBody } from './body';
/** The material specimen parameters and their slider bands. */
export { surfaceSchema } from './inputs';
export {
	/** Display names for the material families. */
	familyLabels,
	/** Display names for the drawing levels. */
	levelLabels
} from './labels';
/** Fixed dimensions and triangle budgets of the sample specimens. */
export { specimenSettings } from '../../../config/surface-specimens';
export {
	/** Ordered sample families and levels from a capture URL. */
	type PlateSelection,
	/** Resolves a board of families or the requested level comparison. */
	readPlateEntries,
	/** Formats the ordered names of the sample plates. */
	readPlateNames,
	/** Formats the plate names and triangle budgets. */
	readPlateReadings,
	/** Formats the body triangle count and budget. */
	readBodyReadings
} from './plates';
