# Terrain grid

Builds an addressed plan from a seed, a site datum and a height sampler.

- XY coordinates, extents and elevations use meters. Bearing is in radians.
- The site accepts an explicit outline or rectangular extents with optional corner cuts.
- `site.maxOutlineDistanceM` defaults to 4,000 m. Every explicit outline point must stay
  within that distance of the datum. On rectangular sites it caps length and width.
- The same inputs and seed retain cell addresses and ordering.

Use `readPlanCellRef` to store a cell address and `readPlanCell` to open it. The grid carries its
plan identity through JSON, clipping and `TerrainGrid.select`. Bare cell keys belong to that
identity. For example, a square and a triangle can both have the key `cell/-4,-4/0`.

The plan scope includes the carrier family, seed, resolved cell size, site origin and site
bearing. Pass a distinct `scope` for each independently editable copy of a site. Changing any
of those inputs gives the plan a new identity. Expanding the outline and resampling the terrain
keep the plan identity. A cell that drops out of the crop or becomes unbuildable resolves as
`missing`. A retained address resolves to its current metric geometry.

A Voronoi corner uses the sorted IDs of every coincident generating site and any clipping sides
that meet there. A short
edge collapse uses the lowest corner key in the cluster. The site outline selects complete
cells. Shoreline cuts create `shore/` keys from the canonical pair of plan corner IDs at the
crossed edge. Corner and shore positions can move while their incidence stays the same. A new
adjacency or short-edge cluster can change which corner and edge keys are present.

Run the fixed plan in [example.ts](example.ts).

Townscaper quads start with equilateral triangles in hexagonal patches. Each patch has a
seed-derived shuffle of shared triangle sides. Pairs and leftover triangles subdivide at
edge midpoints and face centers. Synchronous square-target relaxation moves shared
interior vertices within the plan quality limits. Patch borders stay fixed and share
global vertex addresses. Changing only the crop retains the same geometry and addresses.

Cartesian cells have separate world-X and world-Y spacing. The datum anchors the chart
and the outline selects whole rectangles. Its plan scope uses both spacings and omits the
site bearing, which can rotate the crop. Vertical spacing belongs to the consuming lattice.

`TerrainGrid.fromPolygons` accepts keyed CCW rings in meters, including simple concave
rings. Rings close implicitly and the returned grid lies at Z = 0. Coincident XY corners
share the vertex ID of the corner in the smallest incident polygon ID. This ID uses the
polygon ID and corner index, so moving a corner with the same incidence retains the
vertex and edge IDs. Complete reversed edges give reciprocal neighbors. A crossing,
overlap or partially shared edge invalidates the plan. Cells follow input order and use
the supplied IDs. An explicit namespace is the plan's stable scope across vertex edits.
Use a distinct namespace for each independent plan. A saved reference resolves by cell ID
within that namespace, including references saved with the earlier geometry-bearing scope.
Without a namespace, the ordered input geometry identifies the plan. Values are copied into
a frozen grid.
