# City movement

The city adapter composes parcel lane intervals, selected crossings and rail station access.
Plan vertices retain `ground/<plan-vertex>` addresses. `portalNodeIds` maps parcel entrances to graph nodes.
Lane tap addresses follow their incident portals. Lane sub-edges use the adjacent graph-node
keys and bridges use the crossing path key. See the [address table](../sandbox-world/CONTRACT.md#local-addresses).
Each lane edge keeps its reserved width in meters, hierarchy and walking surface.
Main lanes and promenades cost less per meter. Stair costs take precedence over hierarchy.
Stairs require dry ground outside parcel interiors, alongside column clearance.
Horizontal station docks check the full deck width against the terrain surface and occupied space.
All routes use the shared movement query and its deterministic tie order.
The example uses the first crossing in the fixed-seed city with two station catchments.

## Local edits

Use `createCityMovement` for a fresh read of a layout and optional edited holdings.
A `createCityMovementSession` owns the preceding successful read's lane results by stable lane ID.
Supply immutable input snapshots. Within one plan, the session compares the lane, endpoint
positions and ordered portals. Added or removed parcel outlines invalidate overlapping frontage
probes, including probes from neighboring parcels and previously blocked probes. A changed
outline contributes both its former and current bounds.

A terrain sampler must stay stable between reads, expose a terrain revision, or be accompanied
by inclusive XY bounds for every changed sample since the last successful read. Passing bounds
permits reuse outside those bounds even when replacing the sampler. A changed sampler or
revision without bounds causes a full lane recomputation. A session reads the revision once
and compares its value for both the lane cache and selected bridge surveys. Endpoint positions come from the
supplied layout. A terrain edit that changes the plan must also supply the edited layout.

Every read assembles the current graph in plan order and rebuilds the routing index. A selected
bridge survey can be reused when its deck inputs and terrain remain unchanged.
Station access is surveyed each read. To resurvey rail alignment, pass the edited holdings to
`readCityRail` and supply the resulting rail to the movement read. The returned graph and
portal IDs are detached from the cache, and a failed read preserves the previous successful cache.
