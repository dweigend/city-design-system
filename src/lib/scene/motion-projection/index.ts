/** Module: Projects score readings onto retained drawables and plays them on the stage's frame loop. */
export {
	/** Compiles bindings from tracks to drawables into a plan that restyles without rebuilding. */
	planMotion,
	/** One connection from a track to a fill, lift, glow, fade, warp, reveal or flow. */
	type MotionBinding,
	/** Compiled bindings over one fixed list of drawables. */
	type MotionPlan
} from './bindings';
export {
	/** Projects a run as one square-profile drawable per segment, built once. */
	projectFlowRun,
	/** Returns the drawable id of one segment of a run. */
	readFlowSegmentId,
	/** Resting color and profile width of a projected run. */
	type FlowRunLook
} from './flow-drawables';
export {
	/** Creates a player that advances a score on the stage's frame loop and idles without frames. */
	createMotionPlayer,
	/** Plays, pauses and scrubs one score. */
	type MotionPlayer,
	/** Score, callbacks, autoplay, motion preference and clock of a player. */
	type MotionPlayerOptions,
	/** Play intent, shown time, motion preference and the current frame work. */
	type MotionPlayerState,
	/** A task the stage runs at the start of each frame while it returns true. */
	type MotionWork
} from './player';
