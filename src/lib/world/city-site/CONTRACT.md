# City site

Composes a terrain source and a seeded plan carrier. The default valley and alternate
samplers use world XY meters, Z up, and radians for the bearing.

- `createCitySite` uses the configured valley or an alternate sampler. The sampler returns
  height and signed clearance from water. A wet reading gives the water kind and surface
  height. A null kind means dry ground. Planning, overlays and studies read the same site.
- The city carrier uses the terrain grid's sampled elevation range mode. It admits dry
  ground beyond the bank setback up to the range in `citySiteConfig.maximumCellRiseM`.
  The terrain grid's default interval grade applies to callers without a cell-wide limit.
- Growth takes a prefix of the same ranked carrier as size increases. The layout returns
  `growth.planScope`, `growth.rankedCellIds` and `growth.futureFringe` as plain data alongside the buildable
  grid. Pass that layout to `readCityDistricts` after copying, storing or reselecting the grid.
- The grid retains canonical terrain vertices. The fixed datum anchors the shared
  lattice planes for any growth step.

The example reads the opening town for seed 1201 and uses its growth data to derive districts.

`readCityParcels` reads the fixed holding program at the selected growth prefix.
Parcel and block addresses belong to the plan. Use a block's `memberCellIds` to resolve its
original cells and canonical bays. `readCityDistricts` gives the current density of those cells.
A crossing's ID encodes its addressed path, independent of which of its head cells are active.
Each crossing that can open on the carrier has a main lane at each walkable head. Where a
growth arm does not already start on the first admitted landing cell, a dry edge route
across that cell provides the approach. This keeps it available as soon as the crossing opens.
Promenade detours check water clearance at both endpoints, the midpoint and intermediate
probes spaced no farther apart than the carrier's ground sample step.

An alternate sampler can provide `terrainRevision` as a getter in the site options. Update
the revision with the sampled data on edits and undo. The carrier and trunk index recompute
on demand when it changes. A sampler without a revision getter is treated as immutable.
Read a new layout before deriving parcels after a revision change. Use `recipe` to override
the river-city approach and growth policies. Supplying only `isCrossable` also uses that
predicate to identify the primary channel.

The city recipe declares the coarse level spacing and the number and heights of the storeys
within it. An explicit ordered stack repeats from each coarse plane. Without a stack, the
recipe uses a uniform storey height. The river-city recipe uses two 3.5 m storeys per 7 m level.

The City chapter supplies a parcel budget to `readCityGrid`. It selects the longest
complete prefix within the area and parcel limits. A merged holding counts as one unit of
admission, and all its parcels count toward the budget. The chapter uses
`cityscapeRecipe` and `readCityscapeDistricts` for one-storey bays and a 1–120-storey peak.
Members of a merged holding share their nominal storey count. The river-city settlement
recipe continues to supply the area-based heights for saved worlds.

`readDimensionedCityPlan` qualifies a `city-plan/3` shadow plan for a growth prefix. It
derives its tier from the planned common vertical stack on the full carrier. The result
contains the complete qualified selection or the failed blocks and their diagnostics.
`readDimensionedCityHoldings` gives a complete selection its parcel, footprint and lane
addresses. The default continues to use `readCityParcels` during qualification.

## Parcel space

`readParcelStoreyWindow` intersects the full bays of a parcel's member columns. A level
override changes the roof of a column while its native levels still set the base.
`createParcelSpace` subdivides the parcel from its directed frontage and clips the
storeys to complete bands above the sampled terrain. It returns undefined when no
complete band fits. `readParcelSpace` also gives the terrain range, placement datum
and the reason for an empty window.

`readCityParkMask` reserves existing shore and district holdings using the city seed.
It keeps the addresses and outlines of the underlying parcel plan.

## Fine cells in a coarse bay

Pass a lattice, bay ID and world scope to `readFineCells`. The resolver uses the lattice datum
and the storey heights in the supplied recipe. Each result carries a GRID-1 corner quad, a
storey ref, a fine-cell ref and six outward-wound faces in world meters. Neighbors use the same
face key and corner positions with opposite winding. The datum index stays in the ref when
storey heights change within a band.

The resolver checks the triangulated floor and ceiling over each quad. It emits a whole storey
prism when the combined model fill covers it, including any wedges addressed to neighboring
bays.

The Town's parcel-keyed storey program and salience features are shared with the Sandbox.
The program uses the parcel datum, and corner salience checks net ground beyond frontage.
