/** Module: Shows reusable inspector controls, measurements and parameter references. */

/** Edit caller-owned values and run actions in independently collapsible groups. */
export { default as InspectorPanel } from './InspectorPanel.svelte';
/** Show one group's controls and actions, for example inside a sidebar section. */
export { default as InspectorControls } from './InspectorControls.svelte';
/** Display numeric and text measurements, with a pending state and optional legend. */
export { default as KpiList } from './KpiList.svelte';
/** Format a reading value with its precision and unit, such as "1,420 kg". */
export { formatReading } from './format';
/** Document the same parameter metadata used by the inspector controls. */
export { default as ParameterTable } from './ParameterTable.svelte';
export type {
	/** Editable numeric, boolean or choice field with current value and change callback. */
	InspectorControl,
	/** Independently collapsible group of controls and named actions. */
	InspectorGroup,
	/** Field metadata shared by the inspector and parameter reference. */
	InspectorParameter,
	/** One measurement with optional unit and display precision. */
	KpiReading
} from './types';
