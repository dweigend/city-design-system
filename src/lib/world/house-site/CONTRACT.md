# House site

A parcel house uses its permanent city parcel ID and keyed ring. The portal supplies the directed
frontage side. Edges below the cell-space minimum collapse and the public court
boundary supplies court tags. The parcel ID derives the house seed from the input seed.

The common bay levels of the block members bound the house. When given a terrain sampler,
the cell space samples inside the parcel for its floor and plinth and at the selected entrance
for its lane elevation. `createParcelSpace` exposes that terrain-clipped fine-cell and storey
space before house occupancy validation, while `createParcelHouse` returns a reason when a
parcel has no room for a house and access.

The Town study selects two adjacent perimeter blocks and a merged hall from the default plan.
Each block's placement opts into area-based scale and supplies coincident boundary walls
to face and opening derivation after the occupied spans of its houses are known.

The house recipe selects the subgrid, sizes the coarse level and its storeys, and can assign
uses and construction phases. Profile-driven stock intersects the highest common member base,
the sampled parcel ground and the lowest member roof, then occupies complete datum bands.
A window with zero full bands leaves the holding vacant and retains its portal. Specimen and
persisted parcel houses retain the terrain-based floor datum for their original geometry.
City and Town use the same park and shore policy over the existing plan. Its selections
exclude stock while retaining parcel outlines, identities and frontage addresses.

## Fine cells in a coarse bay

Pass a lattice, bay ID and world scope to `readFineCells`. The resolver uses the lattice datum
and the storey heights in the supplied recipe. Each result carries a GRID-1 corner quad, a
storey ref, a fine-cell ref and six outward-wound faces in world meters. Neighbors use the same
face key and corner positions with opposite winding. The datum index stays in the ref when
storey heights change within a band.

The resolver checks the triangulated floor and ceiling over each quad. It emits a whole storey
prism when the combined model fill covers it, including any wedges addressed to neighboring
bays. The example reads the shared side of two adjacent bays with mixed-height storeys.

## Stock frames

`createParcelHouseFrame` takes the existing placed houses, frame baseline, and terrain sampler.
A level roof qualifies where its addressed storey bodies connect through to a ground plate
under the full bearing pad. The sampler checks that the plate still reaches terrain. This
keeps a detached upper house volume from taking a bearing. Volumes under the placed house parts' upper faces
reserve clearance conservatively. The result uses the structural frame contract and carries
one stable dock address per bay.

## Occupied storey loads

`readHouseOccupancyLoads` uses each occupied fine-cell run and the elevations of its
storey boundaries. Empty cells and open storeys contribute no load. A storey contributes
the fine quad's plan area times its storey height times the caller's nominal density.
In a merged block, the clipped plan areas give the shares carried by each member
column. Shares use the full block so cropping the lattice omits the corresponding
weight without redistributing it.

A storey belongs to the coarse band containing its midpoint. Each column's share goes
equally to the highest joints of the solids addressed to that bay. Using the model's
actual joint IDs preserves the member graph and its existing ground bearings, including
models whose upper plane uses centers or edge midpoints. A load case contains one force
per joint and can be passed directly to the gravity solver.
