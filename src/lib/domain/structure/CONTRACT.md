# Structural members

A graph is a detached, immutable set of metric XYZ joints and undirected members. Z increases
upwards. IDs are nonblank strings without Unicode control characters. Joint and member IDs are
unique within their own namespaces and serialize as JSON strings. Member endpoints are ordered
by ID. Both lists and all analysis output follow ascending string code-unit order. Parallel
members with distinct IDs are allowed. Coincident endpoints, dangling endpoints and duplicate
IDs raise a named validation error.

Pass `definitions` to `createMemberGraph` to add member roles or supply square widths, metal
areas and reference stresses. A section can supply its own reference stress. The graph-wide
reference stress and built-in definitions come from `config/structure`. Members may set
`primary` explicitly or inherit it from their section. The graph copies and freezes the values
used by geometry and analysis.

Supply nonnegative downward forces in kN, once per loaded joint. Missing entries carry zero
applied force. A reverse walk from the supports finds routes that never climb. Pinned and fixed
joints both collect vertical reactions. At a free joint, load splits among descending members
that can reach a support, by metal area. If no descending route is available, level members
with fewer hops to a support share the load by the same rule. Loads never enter dead ends.
Unreachable joints, unreacted force and the relative balance check are reported separately.

On a descending loaded member, axial demand is its routed vertical force divided by the
vertical component of its unit direction. Utilization divides demand by section area times a
nominal reference stress. Level members can transfer vertical load, with axial demand and
utilization left undefined. The result uses `null` for unavailable estimates, including on
unused members and when the demand exceeds the representable range. Subnormal shares round
in member order while conserving the applied force. This is a
vertical routing model. It omits stiffness, horizontal equilibrium, buckling, joint behavior
and the distinction between pinned and fixed restraints. A routed result certifies
reachability and vertical accounting only.

## Supported frame

`createSupportedFrame` builds a straight frame between two plan points in world meters. Both
points mark bearing lines. Add intermediate lines in increasing distance from the start, with
unique keys. A span must fit the limits in `config/structure` in both directions. Each bearing
line has a pad at each edge. The terminal pads sit under the deck ends, and the crossheads and
girders carry the deck between them (CITY-7, CITY-8, FORM-6).

A roof seat is a level convex CCW polygon, an elevation, and a foundation elevation, or
`null` for stock without a verified foundation. Extra bearing outlines can narrow the
continuous stock column below the roof. The full pad plus clearance must fit each outline.
The sampler checks the center and four corners of every pad. Stock foundations must reach
those samples. Where a roof qualifies, the highest clear seat wins, with host and seat
addresses breaking ties. A terrain pier may take the load at an otherwise empty pad. Its foot
reaches the lowest of the five samples. Set `allowPiers: false` to require roof bearings at
both edges of every line (CITY-3, FORM-7, FORM-8).

Roof volumes and optional obstruction volumes reserve clearance. An obstructed frame, span
outside its limits, or station with no grounded bearing returns a named rejection before any
geometry is built. Invalid inputs throw `RangeError`. The result is detached and frozen. Each
bearing records its soffit point, seat, sampled center ground, and foundation. The graph
ends at pinned roof or pier seats. Bearings on stock record the continuation from the roof
to its foundation. The object emits deck, frame, joint, and any pier parts. Each bay has an
upward-facing socket on the deck inside the post collars. Addresses derive from the frame
and stations, so they survive a dimension change that preserves those stations (FORM-5, MAT-1).

## Tied truss example

A symmetric pin-jointed triangle with a pin and a roller carries a vertical point load at the
crown. Each support takes half the load. The graph records their shared vertical restraint. The two rafters are in compression and their horizontal thrust
determines the bottom tie's tension. The axial result stores magnitudes, and the example
identifies the single tensile member by ID. The tie carries no vertical transfer. City
gravity analysis retains its descending load-routing rules.

## Directed gravity transfers

A third argument to `runGravity` declares ordered directed paths independently of the
ordinary gravity routes. Each free load joint can name one transfer with a unique ID.
The member IDs form a continuous simple path from the load joint to the target joint.
A compression target is at or below the source. A tie target is higher. A moment transfer
sends the vertical force to its clamp and reports the product of that force and the
supplied positive finite lever arm in kN·m. The clamp may continue through other members
to ground. The lever arm is supplied in physical meters.

The named member paths are reserved for explicit transfers. For other members, the
reverse support walk finds the fewest explicit transfers needed to reach ground. It
keeps the normal downward and level area splits among routes that do not increase that
count. Every transfer uses the entire force accumulated at its load joint. Intermediate
path joints do not collect or redistribute that force. Rejected declarations leave the
affected free joint without an exit. A transfer is rejected as a cycle if its target
can return to its source through directed transfers, descending members, or level
members. Ground joints end a route. A route without a continuation to ground leaves
its applied load unrouted.

Axial demand is signed. Compression is positive and tension from a tie is negative.
When paths share a member, their axial contributions add with those signs. Utilization
uses the magnitude of the net axial force divided by capacity. Member vertical force
reports the total vertical load carried along the paths.

The result includes rejected transfer IDs and reasons, moment demands, and positive
unrouted forces by joint. Moments follow input transfer order, cycles are reported in
input order within each rejection pass, and unrouted forces follow graph joint order. An unrepresentable
moment is reported as `null`. Omitting the third argument preserves the original
result shape and routing.
