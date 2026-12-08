# House projection

`projectHouseBuild(build, { id, style, seed, slots, detail, placement })` projects a detached
house build into shared-stage drawables (LIB-2, LIB-8). The stage owns GPU resources.
Positions are world XYZ meters with Z up. Placement rotates in radians about world Z,
then translates in meters. IDs follow the build's layer and part IDs under the optional
house prefix. The style material draw is keyed by house ID and seed (MAT-10).
Slots can override the style with a material role name or a model material.
Near includes every layer, mid retains openings and rims, and far omits those small parts.

The stock silhouette and the connected shell project the built footprint and committed
circulation as coarse stage geometry. Dated stock can use the same presentation treatments.

Sandbox and Town can request matte body-only drawing or budgeted cladding for native exterior faces.
Their function view projects the occupied body into the storey bands of its containing fine cell.
