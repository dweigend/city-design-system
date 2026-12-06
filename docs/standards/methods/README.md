# Grammar Bible Method Index

The [method sheets](generative-methods.md) cover the 13 Grammar Bible cards in their original order. Each pillar describes the method's primary responsibility in the [Library Typology](../LIBRARY_TYPOLOGY.md). Layer identifies the proposed owner. Read the [typology and style contracts](typologies-and-styles.md) for building presets and [staged table additions](typology-table-additions.md) for navigation into this catalog.

All rows use the [shared seed, work budget, and acceptance contract](generative-methods.md#shared-contract-and-acceptance). The integration target is [`/architecture/modules`](../../../src/routes/architecture/modules/+page.svelte) through the [#225 architecture graph](../../development/architecture-graph-contract.md) and [#226 variant acceptance](../../../src/lib/world/variant-acceptance/CONTRACT.md), with 12/12 coherent variants. For the tracked siblings, this is a common proof target alongside their own issue scope. Rule 5 counts distinct domain peers across every file of a domain module. A listed limit is a design check to run at implementation. [Architecture Rules 1–5](../ARCHITECTURE.md#rules), [Procedural Principles](../PROCEDURAL_PRINCIPLES.md)

| Grammar Bible method                                                           | Issue                                                             | Primary pillar / owner layer | Rule 5 peer check                                                                                          | Specification        |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------- |
| [Split Grammar](generative-methods.md#split-grammar)                           | [#199](https://github.com/dweigend/city-design-system/issues/199) | B / `domain`                 | Keep partition ≤ 3 peers                                                                                   | Tracked sibling      |
| [Shape Grammar](generative-methods.md#shape-grammar)                           | [#250](https://github.com/dweigend/city-design-system/issues/250) | B / `domain`                 | Keep matching ≤ 3 peers, compose lift in world                                                             | Planned method sheet |
| [CGA Shape](generative-methods.md#cga-shape)                                   | [#199](https://github.com/dweigend/city-design-system/issues/199) | B / `world`                  | World composes form operations, each domain owner ≤ 3                                                      | Tracked sibling      |
| [CGA++](generative-methods.md#cga)                                             | [#251](https://github.com/dweigend/city-design-system/issues/251) | B / `world`                  | World composes frames and fitting, each domain owner ≤ 3                                                   | Planned method sheet |
| [Model Synthesis / WFC](generative-methods.md#model-synthesis--wfc)            | [#240](https://github.com/dweigend/city-design-system/issues/240) | B / `world`                  | World composes global figure and local solve, each domain owner ≤ 3                                        | Tracked sibling      |
| [Boundary Tiling](generative-methods.md#boundary-tiling--wang-tiles)           | [#252](https://github.com/dweigend/city-design-system/issues/252) | E / `domain`                 | Keep tile assignment ≤ 3 peers                                                                             | Planned method sheet |
| [Discrete Aggregation](generative-methods.md#discrete-aggregation--wasp)       | [#253](https://github.com/dweigend/city-design-system/issues/253) | B / `world`                  | World composes ports, pose and guidance, each domain owner ≤ 3                                             | Planned method sheet |
| [Graph Grammar](generative-methods.md#graph-grammar-rewrite)                   | [#254](https://github.com/dweigend/city-design-system/issues/254) | B / `core` + `world`         | Coordinate-free `core/graph-rewrite` stays in core; `world/architecture-graph` handles $SE(3)$ realization | Planned method sheet |
| [L-System](generative-methods.md#architectural-l-system)                       | [#255](https://github.com/dweigend/city-design-system/issues/255) | B / `domain`                 | Keep production evaluation ≤ 3 peers                                                                       | Planned method sheet |
| [Form Finding](generative-methods.md#form-finding--cable-membrane-equilibrium) | [#256](https://github.com/dweigend/city-design-system/issues/256) | C / `domain`                 | Keep net solve ≤ 3 peers, compose supports in world                                                        | Planned method sheet |
| [Facade Grammar](generative-methods.md#facade-grammar-inference)               | [#257](https://github.com/dweigend/city-design-system/issues/257) | E / `domain`                 | Keep inference ≤ 3 peers                                                                                   | Planned method sheet |
| [Floor Plan Synthesis](generative-methods.md#floor-plan-synthesis)             | [#258](https://github.com/dweigend/city-design-system/issues/258) | B / `world`                  | World composes room search and slot/body adaptation, each domain owner ≤ 3                                 | Planned method sheet |
| [Topology Optimization](generative-methods.md#topology-optimization--simp)     | [#259](https://github.com/dweigend/city-design-system/issues/259) | C / `domain`                 | Keep density solve ≤ 3 peers, compose loads and geometry in world                                          | Planned method sheet |

## Implementation and evidence

- **Implemented.** The current [sandbox handover](../../development/sandbox-library-handover.md#library-operations) lists public architecture graph operations and prepared acceptance studies. GRID-10 provides local frames used by the CGA Shape and CGA++ proposals. [Principle register](../../../src/routes/design-principles.ts)
- **Observed.** The Grammar Bible has 13 method cards. Band 12 reports partial WFC results, and band 11 records 12/12 in a tower study with the shared proof open. The [Model Synthesis / WFC sheet](generative-methods.md#model-synthesis--wfc) records the WFC counts. #257 is present in the Grammar Bible and issue tracker and absent from the band 12 issue list.
- **Planned.** #250–#259 are open. #199 tracks the remaining Split Grammar and CGA Shape rule language, and #240 parks the two-level WFC approach. Numeric budgets, registered generators, and review evidence follow their implementation. [Method sheets](generative-methods.md)

## Catalog reconciliation and owner decisions

[#190](https://github.com/dweigend/city-design-system/issues/190) established a schematic for each method and principle with a named source beside it. Keep the source figure, talk or site reference, or th-house evidence with the applicable sheet. Start with an SVG schematic and a written style brief, use a fresh image agent per picture, and allow at most two correction rounds per sheet. Publish original works and citations under DOC-50 through DOC-53. Preserve retired illustrations with their accompanying text under DOC-16. [Documentation Standards](../DOCUMENTATION_STANDARDS.md)

[#202](https://github.com/dweigend/city-design-system/issues/202) requests **19** operation sheets from the revised [#200 catalog](https://github.com/dweigend/city-design-system/issues/200). The stated IDs **G1, B1–B8, T1–T3, V1–V2, and S1–S6 enumerate 20**. Keep the full set of identifiers visible until David reconciles the intended count. The planned layout uses seed-stable computed geometry, hairlines on `#FAF9F6`, white bodies, and one flow color across input, operation, result, and three sizes. Move the relevant reference with each sheet, using a clear main reference or the specified th-01, th-06, th-09, th-13, or th-23 crop. Preserve v1 and obtain David's approval of layer pilots such as B2, T1, and S4 before rollout.

The historical captions below retain the original pairings for traceability. The revised issue questions their precision. #199's subsequent B1–B8 note places attaching at th-26, offset ensembles at th-03, stacking at th-14, rotated interpenetration at th-05, hollowing at th-19, nesting at th-12, folding at th-21, and core docking at th-24. B1/B2 share a placement kernel. Cantilever is assigned to structural rules T1–T3. [#199](https://github.com/dweigend/city-design-system/issues/199)

| Historical principle                            | Caption references            |
| ----------------------------------------------- | ----------------------------- |
| P1 Stacking & Offset                            | th-14 / th-26                 |
| P2 Merging & Penetration                        | th-01 / th-15                 |
| P3 Cut-outs & Subtraction                       | th-15 / th-22                 |
| P4 Nesting & Framing                            | th-12 / th-10                 |
| P5 Joining & Exterior Circulation               | th-03 / th-13                 |
| P6 Growth along a Core                          | th-07 / th-24                 |
| P7 Cantilever & Suspension                      | th-25 / th-17                 |
| P8 Planar Slicing & Folding                     | th-21 (th-16 dropped in #203) |
| P9 Repetition & Rhythm                          | th-10 / th-06                 |
| P10 Rotation, Tilt & Faceting                   | th-05 / th-17                 |
| P11 Roof Figure, Surface Roles & Sponge Accents | th-03 / th-22                 |

[#203](https://github.com/dweigend/city-design-system/issues/203) records the computed form-finding and boundary-tiling pilots and requires comparison against source text. A [follow-up report](https://github.com/dweigend/city-design-system/issues/203#issuecomment-7420866604) describes 12 in-place picture replacements while keeping prior versions as `final-v1.png`. On December 6, David reviewed all 12 sheets ([owner decision](https://github.com/dweigend/city-design-system/issues/203#issuecomment-7456856068)):

- **Approved as-is (4):** Floor Plan Synthesis, L-System, Topology Optimization, and CGA++.
- **Extend beyond boxes (2):** Facade Grammar (add 2–3 non-box examples) and Split Grammar (non-orthogonal geometries).
- **Revise / deepen (6):** P8 slabs/folding (true 3D folding including cuts and unfolding; drop `th-16`), Model Synthesis / WFC (3D vertical + horizontal and arbitrary grids), Shape Grammar (deeper source research), Graph Grammar (true 3D rewriting in all directions), CGA Shape (multiple volume types and non-90° angles as in Müller Fig. 3), and Discrete Aggregation / Wasp (true 3D interlocking rather than 2D slices).

Overall `#203` sign-off remains open until the 8 updated sheets are approved.

In [#241](https://github.com/dweigend/city-design-system/issues/241), David ruled out Image-to-3D in favor of procedural principles plus isolated material references for shaders and studio lighting, and confirmed that `MAT-5`/`MAT-14`/`MAT-15` (distance/focus detail filter and lit acrylic, unblocking [#292](https://github.com/dweigend/city-design-system/issues/292)), infrastructure, basements, and Transparency mode are global library primitives across all render modes.

David's [#162 selection and reference approval](typologies-and-styles.md#one-typology-or-style-on-a-fixed-parcel) remain open.
