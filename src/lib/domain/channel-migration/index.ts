/** Module: Integrates deterministic channel migration and discrete neck cutoffs. */
export {
	/** Integrates a downstream centerline once, with a record of every integration step. */
	runChannelMigration,
	/** Continues a completed history with the same parameters and resistance reader. */
	runChannelContinuation,
	/** Reads a year without moving the simulation cursor or exposing its storage. */
	readChannel,
	/** Visits the integration frames in order, with detached coordinate buffers. */
	readChannelSteps
} from './history';

export type {
	/** Setup, geometry, and optional erosion callbacks for a forecast. */
	ChannelMigrationOptions,
	/** Fresh resistance reader and accepted-step sink for a single integration or replay. */
	ChannelStepContext,
	/** Frozen keyframe history whose coordinate buffers are detached on access. */
	ChannelHistory,
	/** Detached channel and signed curvature in inverse meters at the requested time. */
	ChannelState,
	/** One accepted integration step in packed millimeters, with its discrete events. */
	ChannelStep,
	/** A neck cutoff in chronological emission order. */
	ChannelCutoff,
	/** Equal-length packed coordinates on either side of one continuous interval. */
	ChannelInterval
} from './types';

/** Calibrated nominal migration rate in meters per year for a unit-mobility forecast. */
export { channelMigrationRateMPerYear } from './migration';
