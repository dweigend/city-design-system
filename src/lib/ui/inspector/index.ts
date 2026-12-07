/** Module: Shows reusable inspector controls and parameter references. */

/** Show one group's controls and actions, for example inside a sidebar section. */
export { default as InspectorControls } from './InspectorControls.svelte';
/** Document the same parameter metadata used by the inspector controls. */
export { default as ParameterTable } from './ParameterTable.svelte';
/** A labeled, editable single-line field for a primary inspector control. */
export { default as TextInput } from './TextInput.svelte';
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
