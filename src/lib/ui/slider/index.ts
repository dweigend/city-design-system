/** Module: Adjusts one number within a labeled range. */
/** Set a number on a labeled track, for example bind:value={height}. */
export { default as Slider } from './Slider.svelte';
/** Returns detached ascending schema stops, using a coarse stride for wide ranges. */
export { resolveSliderStops } from './stops';
/** Returns the adjacent exact schema step or endpoint for a slider key. */
export { stepSliderValue } from './stops';
