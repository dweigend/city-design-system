/** Module: Forwards the surveyed shell API for route presets until HE6. */

export {
	/** Spans ordered frontage bays at each course, with a cuff at each end. */
	createBandShell as createFacadeBands,
	/** Spans the four cyclic grips of a tensile sail. */
	createTensileSail as createTensionPatch,
	/** Surveyed frontage grips and course dimensions in meters. */
	type BandShellSpec as FacadeBandsSpec,
	/** Cyclic corner grips, optional edge grips and normalized membrane settings. */
	type TensileSailSpec as TensionPatchSpec,
	/** A surveyed attachment address and its XYZ position in meters. */
	type ShellGrip as EnvelopeGrip
} from '../module-body';
