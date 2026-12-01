# Cell space

`createSubgridSpace` selects corner quads or frontage strips by catalog ID. Callers can supply
a catalog with additional rules. All use counterclockwise parcels with stable corner IDs in
meters. Corner quads preserve their child bay identities across refinement. Strips follow the
lowest keyed frontage edge and retry with fewer rows or columns or split into convex pieces.
The parcel-wide strip cell budget includes columns added by rear corner snapping and all convex
pieces. Each piece gets at least one cell. A convex partition that alone exceeds the budget throws
`RangeError`. Across piece seams, the cells on both sides share the union of strip endpoints, with
identical corner IDs and positions and reciprocal cell neighbours. Parcel boundary sides retain
their edge IDs and frontage and court tags. A subdivision can declare
a minimum width and require a connected house entrance. The split draws no random numbers. See
the garden-lane plot in `example.ts`.

Parcels specify a uniform height or an ordered stack of storey heights. The stack exposes each
boundary from base to roof. `createCellSpaceStoreys` changes the sizing and keeps the subdivision.
Storeys appear in cell order, from bottom to top. `readCellStoreys` takes a world ID to mint refs.
Keys encode the space ID, cell ID, datum tag `d` and signed datum index. Clipping the base or extending the
roof changes the active window and preserves the keys of its surviving storeys.
