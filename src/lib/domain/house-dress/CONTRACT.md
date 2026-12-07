# House Dress

The public entry consumes resolved outlines, oriented wall segments, elevations, and style decisions in world meters. The caller owns addresses, neighboring walls, occupied storeys and seeded decisions. Dress geometry uses XY on the ground, Z up.

- **Styles.** Style and body-role names are the keys of the ordered rows. All roles within a style share immutable defaults. Repeated entries in a choice list carry weight.
- **Profiles and roofs.** Use a convex counter-clockwise ground outline. Insets are capped by the distance from the vertex mean to the nearest side. Pods use the inset profile. The wedge rises away from edge zero. Cones and domes use the vertex mean and return faces in base, ring, and apex order. A flat roof adds no solid. A parapet can be built on a selected edge.
- **Openings.** A neutral band returns its rectangular cuts in side meters and world elevations, together with the corresponding pane boxes. Figure openings return ordered lazy pane and collar solids. The caller supplies one decision per candidate on a sufficiently long wall. An opening with a collar uses the collar's full reach to fit in one exposed rectangle.
- **Fields.** A body face must be planar, with a simple convex outer loop and rectangular holes aligned with its first edge. The patch can accept overlapping rectangular cuts. Concave outlines and polygonal holes raise `RangeError`. The material pattern honors the cuts, and the measured area subtracts their clipped union independently of the triangle budget.
- **Planting and canopy.** The caller chooses eligible outlines and supplies elevations. A court tree fits its crown within the outline and returns trunk and crown as separately evaluated solids. A cap uses the occupied roof outline and its rise. A canopy fits the supplied frontage and inset.
- **Dead loads.** Supply the actual area in m² and density in kN/m², volume in m³ and density in kN/m³, or a point force in kN. Each item contributes one ordered record for its host. Skipped and unloaded items contribute zero. Active load parameters and their product must be finite and nonnegative. The caller resolves which items apply and routes the forces to supports.

See the fixed metric inputs in [example.ts](example.ts) and the assertions in [contract.test.ts](contract.test.ts).
