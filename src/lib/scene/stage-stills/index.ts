/** Module: Serves several still views from one stage, at most one of them live. */
/** Lets one mounted stage capture a still for every id and move into the one in use. */
export { createStageStills } from './stage-stills';
export type {
	/** One stage serving several stills, with its phase and the state of every still. */
	StageStills,
	/** The stage props of one still: geometry, view, fit, presentation, display and label. */
	StillScene
} from './stage-stills';
/** Frame with the captured image of one scene; it hosts the stage while that scene is live. */
export { default as StageStill } from './StageStill.svelte';
