/** Stellwerte of the tower lab (#233). Every rule in `generate.ts` reads its numbers here. */
export const towerConfig = Object.freeze({
	/** Plan cell edge in metres; a tower plan is `footprintCells` square cells. */
	cellM: 5,
	/** Storey height in metres. */
	storeyM: 3.5,
	/** Tower plan side in cells. */
	footprintCells: 4,
	/** Podium ring of cells around a tower, room for terrace boxes. */
	marginCells: 1,
	/** Empty cells between twin towers; the sky bridge spans this gap. */
	twinGapCells: 1,
	/** Inclusive storey range drawn for a tower. */
	storeys: { min: 12, max: 40 },
	/** Inclusive storey range of the base and crown bands. */
	baseStoreys: { min: 2, max: 4 },
	crownStoreys: { min: 2, max: 4 },
	/** Inclusive storey range of one twist segment inside the shaft. */
	segmentStoreys: { min: 3, max: 5 },
	/** Twist field: absolute yaw grows as (t ** exponent) × twistMax along the shaft, t in [0, 1]. */
	twistExponent: { min: 0.8, max: 1.6 },
	/** Rotated bodies keep this ratio of their rotated extent inside the slot (containment margin). */
	twistContainment: 0.97,
	/** Shaft fill tapers from its band fill by this ratio towards the crown. */
	shaftTaper: 0.06,
	/** Terrace boxes sunk into the podium roof beside the shaft: guest fill (X = vertical depth
	 * axis after the insert) and sink depth. */
	terrace: { fill: [0.55, 0.7, 0.6] as const, depthM: 0.8, clearanceM: 0.1 },
	/** Crown box sunk into the top roof. */
	crown: { fill: [0.75, 0.6, 0.6] as const, depthM: 0.9, clearanceM: 0.1 },
	/** Sky bridges: count range, storey window as a share of the lower tower, span mode. */
	bridge: { min: 1, max: 2, window: [0.35, 0.8] as const, mode: 'deck' as const },
	/** Default generator parameters. */
	defaults: {
		storeys: undefined as number | undefined,
		twistMaxDeg: 60,
		/** Plan fill of base, shaft and crown band. */
		setbackTiers: [1, 0.86, 0.68] as readonly [number, number, number],
		insertDensity: 0.6,
		twin: false
	},
	/** Camera of the lab tile: bearing and elevation in radians, view fill, zoom. */
	camera: { bearing: -0.72, elevation: 0.32, fill: 0.92, zoom: 1 }
});
