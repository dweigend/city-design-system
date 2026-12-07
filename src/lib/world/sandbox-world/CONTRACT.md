# Sandbox world

The city adapter resolves parcel, portal, lane, crossing, bridge, graph-node, graph-edge, block,
plan-cell, plan-edge, plan-node and shore-node [world references](../../core/ref/CONTRACT.md). The
[document](../../domain/sandbox-document/CONTRACT.md) resolves the placement kind. The adapter's
placement host resolvers handle private parcels and ground movement edges. Asset offerings come
from those installed resolvers. A valid parcel with no room for a house keeps its address and
returns a garden reason.

Pass the active document to `resolveReference` for a storey or house part. The adapter looks up
the parcel placement and resolves it with the world's house recipe. A storey includes its
footprint and absolute elevations. An unavailable placement or
part or stale document revision returns `missing`. A foreign world or document returns
`different-world`. A custom subdivision catalog or storey program needs a stable recipe key.
The world ID includes the resolved recipe when it differs from the built-in defaults.

The city plan namespace uses its address-generator revision, city seed, carrier family and
cell size, frame and terrain source identity. The topology revision hashes ordered address and
incidence data, including discrete column levels. Metric geometry belongs to the terrain or
placement inputs. The world copies the columns and their nested data when it opens the snapshot.
Saves from earlier topology hashes still replay using their world ID and host addresses. Supply a
revision for a custom sampler and a common custom terrain ID to keep the scope across its
revisions. Each separately editable world with otherwise identical inputs needs a distinct
scope. The default valley adapter identifies a generated plan, so copies of the same
generated plan share its namespace.

The document also stores the scope from the generated plan. The city checks that both the
uncut plan, buildable subset, growth ranks and columns belong to the selected carrier before
opening a sandbox.
Voronoi saves from the earlier corner rule belong to the previous address namespace.

## Placement replay and projection

Supply generated place records to `createDocument(stock)` to start with a populated baseline.
Player strokes can overwrite that stock or clear a slot. Undo and redo keep the original
placements available for recovery. The [document contract](../../domain/sandbox-document/CONTRACT.md)
defines the stock, history, and override fields in `sandbox/4`. The world reads compatible
`sandbox/3` saves and writes `sandbox/4`, keeping the saved position and redo history.
A retained orphan resolves again when the host returns in the same world.

The sandbox loads saves from before its house program with `restore(json, { allowUnprogrammedHouses: true })`.
This option matches the earlier ID for the current plan. The restored document uses the current
house recipe and keeps its placement edits and history.

A cell override changes the top of an existing built column. The count is an integer measured
from the cell's original floor. The house clamps positive counts to the allowed parcel height.
A count of zero clears the column and leaves an open passage at a gate. Invalid cells and changes
that leave an unusable entrance, shared court access, or house cause the stroke to fail before
wall exposure and part addresses are derived.

A finish carries a world-scoped house-part reference and a material family with an optional
palette tone. The reference must name the placement's parcel. A missing part leaves its saved
finish dormant. When the part returns, the finish applies again. A remove-and-place type swap
starts with the new record's finishes. Undo restores those of the previous record.

The placement cache attaches to one document. Changes in structural inputs resolve occupancy
and rebuild neighbors whose party-wall exposure changes. A finish-only edit reuses the house
and its exposure and restyles its projected surfaces. Scene applies the family face and any
grain allowed at the current detail to the addressed part and its existing cladding. It keeps
the drawable shapes and authored geometry, including pattern meshes and strokes.

The exchange example reopens one `sandbox/4` save in separate plan and spatial readers. It
passes rail and ground survey records alongside the save and resolves parcel, house, grove,
lane, bridge, storey and part refs against the shared world. The rail record encodes the straight
line's infinite radius as `unbounded`.

## House connections

`placeHouseConnection` joins the active house's entrance to the ground lane node for its
permanent frontage portal. The approach uses the registry walkway width. Its full horizontal
footprint must clear every built fine cell in the intersected parcels. A boundary touch is
allowed. An intersection exceeding the square of the parcel plan's linear tolerance returns
`landing-overlap` before the document changes.

The connection uses a reserved `house-connection/<parcel ID>` graph-edge host and an
`access/walkway` placement record in the existing save format. The record participates in the
same history as the house. The sandbox erases the house and its connection in one stroke.
`readMovementNetwork` and `buildHouseConnections` derive the route and deck from the active
history state. If another edit changes the house or blocks the landing, a saved record stays
dormant until the entrance and clear approach return. A parcel whose frontage node disappears
on restore keeps its connection record as an orphan.

## Survival

| Edit                                                                          | Reference outcome                                                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Geometry moves within the same incidence and ordering                         | Local topology keys and placement slots survive. The resolver returns the current geometry.                  |
| Growth adds addresses through a district threshold                            | Existing parcel, portal and lane interval addresses survive. A new tap can split an existing graph sub-edge. |
| Crossings reorder                                                             | Crossing keys and ground bridge keys survive.                                                                |
| A host disappears or is replaced by a split or merge                          | The former address resolves as `missing`. A saved placement becomes an orphan in its history.                |
| A ground point moves within its rounded XYZ grid slot                         | Its address survives. Motion to another slot addresses a different point.                                    |
| The plan family, seed, cell size, frame or address-generator revision changes | References resolve as `different-world`.                                                                     |
| Undo or redo                                                                  | A placement reference resolves when its slot is usable and occupied at the new history position.             |

Snapshots match surviving addresses by kind and key. Callers that allow an address to be reused
for a different feature must change the scope or supply a new local key. Comparing two detached
snapshots cannot detect intermediate disappearance and recreation. Terrain edit lineage remains
a separate contract.

## Local addresses

`JSON(…)` means a JSON array serialized without whitespace. Coordinates are in world meters, XY
horizontal and Z up. Integer lattice levels are relative to the city datum. Ground slot indices
are relative to world XYZ zero and round each axis to the nearest configured millimetre, with ties
toward positive infinity. A bare ID only has meaning within its owning topology.

| Address       | Current local key                                                                                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan cell     | `cell/i,j/part` for regular carriers, `sector/ring/sector` for polar, `site/i,j` for Voronoi, or `face/<sorted base-node ids>/split/<corner>` for organic and free quad                                                           |
| Plan node     | `node/i,j`, `center` or `radial/ring/sector`, `bisector/JSON(sorted generating sites)`, or organic `base/i,j`, `edge/<plan edge>`, `face/<sorted base-node ids>/center`. A collapsed Voronoi cluster takes its lowest member key. |
| Plan edge     | Sorted endpoint pair joined by a pipe. If either ID contains a pipe, two leading pipes followed by the JSON pair.                                                                                                                 |
| Shore node    | `shore/JSON(sorted plan-edge endpoints)`. A clip returning the original land node uses its plan-node ID.                                                                                                                          |
| District      | `district/<earliest ranked member>` for a connected district and `<density kind>/<earliest ranked member>` for a density region                                                                                                   |
| Bay           | `<plan cell>/level/<level>`                                                                                                                                                                                                       |
| Face          | `cap/<bay>` at a level plane, `side/<plan edge>/level/<level>` for a coarse side. Child faces use the JSON array of sorted logical point IDs.                                                                                     |
| Child bay     | `<bay>/child/JSON(corner, half)`                                                                                                                                                                                                  |
| Fine cell     | `<URI-escaped parcel>[/ear/JSON(corner keys)]/child/JSON(corner)` plus one `/child/JSON(role)` per refinement                                                                                                                     |
| Strip         | `<URI-escaped parcel>[/part/<part>]/strip/JSON(column, row)`. The column parent omits the row. A convex part that stays whole uses its part key.                                                                                  |
| Storey        | `JSON(space, fine cell, "d", datum index)`                                                                                                                                                                                        |
| House part    | `JSON(house, part ID)`                                                                                                                                                                                                            |
| Block         | JSON array of sorted plan cell IDs                                                                                                                                                                                                |
| Parcel        | `JSON(block, split path)`, with component ordinal followed by binary cut choices                                                                                                                                                  |
| Parcel corner | `corner/JSON(portal, corner count, CCW offset from the supporting side)`                                                                                                                                                          |
| Lane interval | `JSON(support, endpoint pair)`, with a plan edge or `JSON("shore", cell)` as support                                                                                                                                              |
| Portal        | `JSON(parcel, lane, "frontage")` or `JSON(block, lane, "court")` for a public court entrance                                                                                                                                      |
| Crossing      | JSON array of ordered plan path nodes, starting at the lower bank-node key                                                                                                                                                        |
| Graph node    | `ground/<plan node>`, `lane-tap/JSON(lane, sorted incident portals)`, the entrance's portal key, `level/<level>/<ground node>`, or `station/<station>`                                                                            |
| Graph edge    | `lane/JSON(lane, from node, to node)`, `access/<portal>`, `bridge/<crossing>`, or `dock`, `dock-stair` or `station-stair` followed by `/<station>`                                                                                |
| Joint         | `vertex/<plan node>/level/<level>`, `cell/<plan cell>/level/<level>` or `edge/<plan edge>/level/<level>`                                                                                                                          |
| Member        | JSON array of sorted joint IDs                                                                                                                                                                                                    |
| Asset         | Registry-defined slash-separated lowercase kebab-case segments                                                                                                                                                                    |
| Host          | Host kind and its local key, with `JSON(x index, y index, z index)` for ground                                                                                                                                                    |
| Placement     | `JSON(world, host kind, host key)` for the document's one slot per host                                                                                                                                                           |

`readSandboxPlanSave` reads the save envelope and selects the generator revision from the
leading world ID tuple. Historical non-Voronoi worlds use `city-plan/1` and historical
Voronoi worlds use `city-plan/2`. `readDispatchedSandbox` checks the constructed identity
and scope before replay and returns the prospective snapshot and document together. The
known pre-sculpture `sandbox/3` fingerprint is compatible with the preserved Town topology
fixture. The live Sandbox continues to use the historical generator during qualification
of `city-plan/3`.

`createDimensionedSandboxWorld` constructs a revision-three snapshot after the parcel
plan passes qualification and its portals reach the ground graph. Its saves include the
city extent and plan scope. The Sandbox reconstructs a saved valley and verifies its
identity before replacing the open projection. The stock and stroke formats are shared
with the historical revisions.
