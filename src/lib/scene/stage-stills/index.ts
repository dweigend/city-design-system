/** Module: Serves several still views from one stage, at most one of them live. */
/** Lets one mounted stage capture a still for every id and move into the one in use. */
export { createStageStills } from './stage-stills.svelte';
export type {
	/** One stage serving several stills, with its phase and the state of every still. */
	StageStills,
	/** The stage props of one still: geometry, view, fit, presentation, display and label. */
	StillScene
} from './stage-stills.svelte';
/** Frame with the captured image of one scene; it hosts the stage while that scene is live. */
export { default as StageStill } from './StageStill.svelte';
/** Decides which still the one stage serves next, from events and without a DOM. */
export { createStillQueue } from './queue';
export type {
	/** What one still shows: nothing yet, its image, the live stage, no image or no scene. */
	StillState,
	/** Where the shared stage stands, from not started to released. */
	StillsPhase,
	/** A detached reading of the queue: phase, target, capture, live still and states. */
	StillsSnapshot
} from './queue';
