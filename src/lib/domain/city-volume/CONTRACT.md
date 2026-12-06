# City volume

Assigns district identity, density and levels to an immutable plan, then builds the carrier lattice.

- Growth starts at one source per connected set of eligible dry regions. It expands through
  shared edges and enters adjacent regions at crossing heads.
- A district is a connected set of occupied plan cells. The lowest-ranked founding plan
  address gives it the ID `district/<cell>`. A merger keeps the earliest founder's ID.
  Density follows cumulative accessible area and may change within a district. A
  `densityRegionId` identifies one connected patch of a single density for display.
- Ground joints sit at the terrain corners. Above ground, every joint on an upright lies
  on a shared level plane. Body-centered hubs use the triangulated bay caps and sampled
  ground at their own horizontal position. A concave bay uses a strictly interior hub, with
  a triangle centroid as a fallback, and braces to the corners it can reach within its plan.
  Its hub starts at the nominal storey midpoint and rises to the sampled cap if needed.
  If the vertical bounds leave no room, the bay has no hub.
- A joint clamped to terrain carries `groundContact: true`. The flag does not enter its address.
- A column roof has the assigned number of levels above the plane at or above the highest
  corner. Structural columns can come from the district profile or from a supplied level and kind
  assignment. The lattice accepts a plane spacing and level cap, with defaults of 7 m and 15 levels.
  Validation rejects duplicate cell IDs, duplicate corners within a ring and conflicting positions
  for a shared corner ID. The lattice also checks each occupied span before allocating geometry.
- Canonical bay addresses follow the plan and level. A bay carries its parent plan cell ID,
  lower level, counterclockwise plan corners, floor, ceiling and sides in plan edge order.
  Stacked bays share the cap at their common level. Neighbors share the side named by their
  plan edge and lower level. Face loops resolve in `bayCorners`, including collapsed contacts.
- Each model emits its own `nodes`, `edges` and outward-wound solids. A clamped internal
  diagonal can divide one bay into multiple solids. Where a frustum meets a full bay, both
  solids reuse the same face and joints. Concave caps use the same exact ear split for
  height sampling, solid faces and fill. Plane lattices build over these triangles and
  keep the original bay and parcel addresses. Each triangle can carry a tree foot. A dual
  member can cross an internal triangle side where it stays within the two triangles.
- `subdivideBay` assigns a plan kite to every corner and divides each kite vertically.
  For a quad this gives eight child bays. A child face or edge is a sorted tuple of logical
  point IDs, so either incident bay can derive it from the same plan and level addresses.
  Logical points have no interpolated positions.
- Taper holds the corners of a concave parcel in place, including its shared edges.
- Coordinates are in world meters, with Z up. Keyed draws replay for a fixed seed.

`createCityscapeDistricts` takes a buildable plan, its growth order, a seed and the height of one
storey in meters. Each structural level is one storey. The first holding reaches the selected
peak on a nonempty plan. A peak of one gives every column one storey. Supply complete merged
holdings as height groups to give their members the same storey count.

The profile reports `maximumNeighborStepStoreys`. It is 35% of the selected peak rounded down
with a minimum of one storey. The skyline raises the lower sides of steep shared edges until
the limit holds. Extending the same growth prefix at a fixed peak, seed and complexity never
lowers an existing column. The area-based settlement used for saved worlds uses
`createCityDistricts`.

The example builds a braced hex lattice and resolves the floor and child addresses of its first bay.

## Spatial lattices

The architecture site adds Freudenthal, octet, BCC, FCC, 3D Voronoi, octree and hexagonal
prism choices. Their tessellations use a common world XY origin and the supplied Z datum.
Tile spacing is derived from the structural level height. Voronoi sites and octree
refinement use independent streams keyed by tile coordinates and the spatial seed.

Each tessellation is cut at the canonical bay boundary so a fragment retains its level,
plan cell and parcel ownership (FORM-9, FORM-12, GRID-2, GRID-7). Convex warped bays use
the foundation fan. A bay with a concave outline or collinear seam corners is split into
triangles that preserve every boundary edge. Each column keeps its plan split at every
level. Coincident cuts share coordinates within an addressed corner, edge or column interior.
Shared faces require the same addressed plan edge. A corner shared in isolation cannot
join faces across otherwise independent parcel boundaries.

Short cut edges and undersized cut faces contract at every incident face. The kept joint
must lie on every bay boundary plane of the removed joint, including parcel seams and
storey planes. Where either endpoint preserves those planes, the contraction favors the
most specific plan feature and then ground or storey contacts.

A fragment below one liter is absorbed into a neighbor in its bay when their combined
boundary remains closed. A fragment that would round to zero liters and has no such
neighbor fails the lattice build.
