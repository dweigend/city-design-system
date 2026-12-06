# Swept tubes

`createSweptTube` uses an ordered, open polyline in XYZ meters. Each endpoint
tangent follows its adjacent span. Interior tangents bisect the adjacent unit
span directions. A circular section is transported by the shortest rotation
between tangents, with a stable axis chosen at the start when no transverse is
given. Supplied endpoint transverses must be unit vectors perpendicular to the
respective tangent. An end-only constraint sets a common roll for all frames.
When both endpoints constrain roll, the sweep distributes the shortest residual
roll by arc length. A half-turn consistently rolls in the positive direction.
Intermediate sections keep the applied roll increments within the configured
step limit.

The indexed shell has open ends and consistent outward winding. The first
vertex of each ring follows its transverse. End anchors face out of the run and
retain the transverse of the corresponding ring. Centerline samples stay in
input order. The result is detached from the input and contains no appearance
data. Outputs may be composed as separate object slots.

Optional FORM-5 collars form one mesh of closed annular sleeves. Each sleeve
follows the tube frame at an endpoint, a selected centerline index, or a
multiple of the optional rib spacing measured from the start. Duplicate joint
indices and coincident stations produce a single sleeve. Width is centered at
each station. The inner radius is at most the tube radius, and the outer radius
exceeds it.

Invalid options, invalid joint indices, non-finite coordinates or distances,
closed runs, zero-length or numerically collapsed spans, and tangent reversals
raise `RangeError`. The owning mesh settings bound section and facet counts.
Callers supply sufficient samples and clearance for the chosen radius and
collars. The sweep does not test self-intersection or repair tight bends.

## Drawing buffers

`readShapeArrays` keeps indexed input positions and indices by reference. For extrusions it
returns meter-space positions and cap and wall indices in the former Three r187 order.
[Earcut 3.0.2](https://github.com/mapbox/earcut/tree/v3.0.2) (ISC, 6,955 B minified)
triangulates concave caps in the same order as Three r187. Its development-only declarations
come from `@types/earcut` 3.0.0 (MIT, 2,408 B for `index.d.ts`). `scene/surface` supplies Earcut
to the headless `core/mesh` drawing functions, and the inspector uses the same revision to count indices
before accepting crease groups. The standalone triangulator keeps three.js in the scene layer
and lets the mesh assembler and inspector codec run in Bun.
[Architecture rules 4 and 9](../../../../docs/standards/ARCHITECTURE.md#rules)

`createDrawMesh` produces detached, ordered buffers for projection. Positions round once to
Float32. At a coordinate magnitude of 1,800 m the absolute rounding bound is about 0.061 mm.
Metric queries, casting, and edge decisions keep the source coordinates. Smooth meshes
accumulate area-weighted normals at the original indices. Flat meshes repeat each triangle's
vertices in index order. Output indices are Uint32.

`readCreaseEdges` and `readBoundaryEdges` accept up to 2²⁶ finite source vertices. Render
welding rounds each coordinate multiplied by the supplied intervals per meter using
`Math.round` (ties toward positive infinity, signed zeros equivalent). Numeric lookup
checks equality of all three rounded coordinates, including when hashes collide.
Creases retain the first two incident nondegenerate faces and keep each group's insertion
order. Crease group ends must be nondecreasing integers between zero and the index count.
Invalid ends raise `RangeError` before any edges or provenance are written. Boundaries toggle
edge incidence by parity and can extract each cell's rim before
welding. Segments and normals round to Float32 after these decisions. Optional provenance
returns the original endpoint and face indices.
