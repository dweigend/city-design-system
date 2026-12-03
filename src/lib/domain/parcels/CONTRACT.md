# Parcels

`createParcelPlan` takes a fixed XY carrier, width reservations, ordered pair proposals
and a holding program. Its `read` method selects whole blocks. Rings close implicitly,
with the outer ring counterclockwise and holes clockwise. Coordinates are in meters.
Booleans use local integer coordinates with a quantum of one fourth of the linear tolerance.
Each axis rounds to the nearest quantum with ties toward positive infinity. A snapshot reports its linear tolerance.
See the [address table](../../world/sandbox-world/CONTRACT.md#local-addresses) for local keys.
Realized parcels include keyed corners. A frontage portal's directed side names two consecutive
corners in the parcel ring, independent of the ring's starting vertex.
Lane reserves extend into the incident block, with local joins at shared corners.
An undersized net component becomes open public ground.
Gross block area accounts for reserved lanes, court, passage, open ground and parcels.
The module draws no random numbers. The exhibition example uses six cells and two walkways.

## Dimensioned qualification

`subdivideBlock` qualifies one dry component with directed, named boundary intervals. The
convex OBB search uses exact lattice projections to order orientations, prefers midpoint
cuts, then tries orthogonal and frontage-normal candidates. The convex frontage-strip
mode may reserve a bounded core when the caller provides a depth and a named access side.
The skeleton mode reads labelled faces from a pinned wavefront solver for simple rings.
It slices each face along the lane and repairs pieces across shared boundaries. Each
candidate returns to the same partition checks, including traced corner bisectors.
Standalone Voronoi uses two draws per proposed site from a stream keyed by revision,
block and attempt. It retries the complete bounded partition when a field fails a gate.

Publication requires a conservation ledger, reciprocal boundaries, valid dimensions,
aspect and angles, and group uniformity. Addressed lots also need a fitting rectangle
and a continuous legal frontage with a door, portal and centerline tap. The approach
uses the lane supplied in the input. The world resolves its elevation and connectivity.
Reported field and lot IDs include candidate lineage. The solver returns typed diagnostics
for holes, incomplete wavefronts and partitions that exhaust their candidate budget.
