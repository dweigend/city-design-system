import { defineSettings, settingValues } from '../setting';

export const settings = defineSettings({
	bridgeWidthM: {
		value: 5,
		unit: 'm',
		meaning: 'Width of the crossing near grade',
		principle: 'CITY-5'
	},
	bridgeRampLengthM: {
		value: 9,
		unit: 'm',
		meaning: 'Length of each bank transition on the public river bridge',
		rationale: 'Rise gently from shore to the raised water span'
	},
	bridgeProbeStepM: {
		value: 1,
		unit: 'm',
		meaning: 'Maximum interval of terrain probes over the bridge deck footprint',
		rationale: 'Check the full width and the miter corners for bank intrusion'
	},
	bridgeClearanceResolutionM: {
		value: 0.01,
		unit: 'm',
		meaning: 'Smallest bridge footprint patch checked against the surface bound',
		rationale: 'Reject spans whose clearance cannot be certified near a fixed landing'
	},
	bridgeClearanceReserveM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Additional crown rise tried when the sampled profile cannot be certified',
		rationale: 'Reserve clearance for the area bound without relaxing the grade limit'
	},
	bridgeAbutmentLengthM: {
		value: 5,
		unit: 'm',
		meaning: 'Length of each end transition where the slab seats into the bank',
		rationale: 'Join the at-grade landing without burying the walking surface'
	},
	bridgeSeatToleranceM: {
		value: 0.05,
		unit: 'm',
		meaning: 'Vertical tolerance where the walking surface meets the bank',
		rationale: 'Allow minor dry-bank crossfall at the lane contact'
	},
	bridgeMaximumGradeRatio: {
		value: 0.125,
		unit: 'm/m',
		meaning: 'Maximum grade on any bridge deck segment',
		rationale: 'Reject spans that would need a steep release from their fixed landings'
	},
	bridgeFreeboardM: {
		value: 0.35,
		unit: 'm',
		meaning: 'Clearance from the normal water surface to the underside of the deck',
		rationale: 'Keep the pedestrian slab out of the surveyed channel'
	},
	bridgePierIntervalM: {
		value: 26,
		unit: 'm',
		meaning: 'Nominal span between bridge bearings',
		principle: 'CITY-5'
	},
	groundTraceStepM: {
		value: 8,
		unit: 'm',
		meaning: 'Maximum terrain sampling interval along reserved lanes',
		rationale: 'Follow the same ground as the plan'
	},
	preferredLaneCostRatio: {
		value: 0.8,
		unit: 'm/m',
		meaning: 'Cost per meter along a main lane or promenade relative to a local lane',
		rationale: 'Prefer the designated through routes on otherwise comparable walks',
		bounds: { exclusiveMin: 0, max: 1 }
	},
	stairCostRatio: {
		value: 4,
		unit: 'm/m',
		meaning: 'Cost per meter of stair travel',
		rationale: 'Include the inconvenience of switching levels'
	},
	stairFlightRiseM: {
		value: 3.5,
		unit: 'm',
		meaning: 'Maximum rise along one flight of a switchback',
		rationale: 'Use half a nominal lattice level'
	},
	stairRunRatio: {
		value: 1.65,
		unit: 'm/m',
		meaning: 'Horizontal run per meter of stair rise',
		rationale: 'Allow walkable treads'
	},
	stairFlightSeparationM: {
		value: 1.8,
		unit: 'm',
		meaning: 'Distance between the two flight axes of a switchback',
		rationale: 'Leave space between flights'
	},
	stairFootprintProbeStepM: {
		value: 1,
		unit: 'm',
		meaning: 'Maximum spacing of dry-ground probes over a stair footprint',
		rationale: 'Resolve small changes in bank position'
	},
	stairBearingCount: {
		value: 32,
		unit: 'directions',
		meaning: 'Number of stair orientations tested around a node',
		rationale: 'Sample acute corners while retaining stable order'
	},
	railTerrainSlopeBoundRatio: {
		value: 2,
		unit: 'm/m',
		meaning: 'Grade allowance used by the valley rail demo terrain envelope',
		rationale: 'Reserve clearance between the span probes on the regional terrain'
	},
	localRailMaximumRiseM: {
		value: 32,
		unit: 'm',
		meaning: 'Tallest permitted local guideway above surveyed ground',
		rationale: 'Limit switchback climb and keep the line at urban viaduct height'
	},
	localRailMaximumSpanM: {
		value: 120,
		unit: 'm',
		meaning: 'Longest unsupported local rail span',
		rationale: 'Limit skipped viaduct bearings to one nominal interval'
	},
	localRailHeadingCount: {
		value: 12,
		unit: 'directions',
		meaning: 'Undirected headings for the compact city rail survey',
		rationale: 'Look for through gaps in multiple plan directions'
	},
	localRailCorridorStepM: {
		value: 4,
		unit: 'm',
		meaning: 'Distance between parallel candidates in the local rail survey',
		rationale: 'Resolve openings between buildings'
	},
	localRailWindowShare: {
		value: 0.5,
		unit: 'ratio',
		meaning: 'Share of the smaller city window dimension surveyed by the local line',
		rationale: 'Run through the city and keep both ends in the staged terrain'
	},
	localRailShortWindowShare: {
		value: 0.3,
		unit: 'ratio',
		meaning: 'Share of the city window for shorter local rail candidates',
		rationale: 'Fit tight central corridors where the longer survey reaches an obstruction'
	},
	localRailDockReachM: {
		value: 30,
		unit: 'm',
		meaning: 'Maximum horizontal walk from a station stair to a local platform',
		principle: 'CITY-4'
	},
	railHalfLengthM: {
		value: 4000,
		unit: 'm',
		meaning: 'Half-length of the regional rail demonstration',
		rationale: 'Cover the valley measurement reach'
	},
	railCorridorStepM: {
		value: 60,
		unit: 'm',
		meaning: 'Spacing of parallel rail corridors',
		principle: 'CITY-4'
	},
	railCorridorCount: {
		value: 14,
		unit: 'corridors/side',
		meaning: 'Parallel rail candidates surveyed on either side of town',
		rationale: 'Compare nearby routes across both terraces'
	},
	railDockReachM: {
		value: 180,
		unit: 'm',
		meaning: 'Maximum horizontal reach of a station dock',
		rationale: 'Constrain the demonstration to local connections'
	},
	railCatchmentSpacingM: {
		value: 700,
		unit: 'm',
		meaning: 'Along-valley spacing between catchment centers',
		rationale: 'Two town station catchments at walking distance'
	},
	railCatchmentHalfWidthM: {
		value: 250,
		unit: 'm',
		meaning: 'Along-valley half-length of each station catchment',
		rationale: 'Keep docking areas disjoint'
	}
});

export const defaults = settingValues(settings);
