# Generative Method Sheets

These sheets specify planned City Design System adaptations. The Grammar Bible card is the project reference named by each issue. Details from corrected illustrations come from the [#203 replacement report](https://github.com/dweigend/city-design-system/issues/203#issuecomment-7420866604). The public sources describe the underlying methods. Inputs, ownership, work limits, and probes below are proposed implementation contracts. The owning configuration will set numeric limits and tolerances, and the headless examples will verify them.

## Shared contract and acceptance

Each sheet uses the issue-facing signature `generate(seed, params)`. Use the [graph contract](../../development/architecture-graph-contract.md#reproduction-and-compatibility) and [Procedural Principles](../PROCEDURAL_PRINCIPLES.md). Record the generator version, normalized uint32 seed, ordered inputs and config revision, stream addresses, draw order, and any continuation. Use node-, purpose-, and subject-scoped Mulberry32 streams for unlocked decisions. Locked inputs, invalid proposals after selection, deterministic solver steps, and projection consume zero additional draws. Use stable IDs from input identity and rule path. Replay compares geometry, IDs, output order, diagnostics, and continuation. Version any change to behavior or draw sequence, and preserve the replay of saved versions.

Work limits count operations, including rejected proposals. Declare bounds, units, tolerances, and the outcome on exhaustion before implementation. Publish only validated data, with explicit failure when the requested result cannot be produced. Keep topology, metric geometry, and physical pose distinct. Domain and world use meters, radians, and Z-up. Image-based input uses named pixel coordinates and an explicit adapter to face-local dimensions. Scene assigns finishes to named slots and converts coordinates at the projection boundary.

For each of #250–#259, register the versioned generator in [#225's architecture graph](../../development/architecture-graph-contract.md) and expose the same generator in [`/architecture/modules`](../../../src/routes/architecture/modules/+page.svelte). Run [#226's variant acceptance](../../../src/lib/world/variant-acceptance/CONTRACT.md) with a declared Cartesian matrix of **P parameter sets × S seeds = 12 variants** (default `1 × 12`, or an explicitly declared factor pair such as `2 × 6` or `3 × 4` when a sheet compares parameter regimes like guidance modes or link kinds). `readVariantAcceptance` runs every parameter set across all `S` seeds and computes diversity across seeds _within each parameter set_; declare `(P, S)` and the grouping in the study config so coherence and within-set diversity stay unambiguous. Require **12/12 coherent variants** with the sheet's presence probe and the applicable shared checks. Record failures per invariant and per-set diversity. Measure the tagged headless result and its provenance. Exercise the boundary case separately so an expected rejection never substitutes for the feature's presence in a successful variant. Keep seed, interventions, and reset visible. Provide a fixed-input public example and a headless contract test.

Capture the labeled **hardware-GPU 4×3 sheet** and the inspector at desktop and **390 px**. Record revision, renderer, seed, camera, scale, and viewport under the [screenshot standard](../DESIGN_STANDARDS.md#browser-and-screenshot-sign-off). Freeze the comparison inputs before capture. The [principle register](../../../src/routes/design-principles.ts) owns any design rule changed or created at implementation. [Documentation Standards](../DOCUMENTATION_STANDARDS.md) govern source, measurement, and owner sign-off.

## Shape Grammar

- **Issue and reference.** [#250](https://github.com/dweigend/city-design-system/issues/250), Shape Grammar card. George Stiny and James Gips, _Shape Grammars and the Generative Specification of Painting and Sculpture_, IFIP Congress 1971 proceedings, 1972. [Source text](https://library.snls.org.sz/OCW/MIT%20OCW/architecture.mit.edu/sites/architecture.mit.edu/files/attachments/publications/SGIFIPSubmitted.pdf).
- **Layer and pillar.** B, `domain` for marked planar rewriting. Compose the resulting plan with the massing lift in `world`.
- **Inputs and seed.** `generate(seed, params)` takes a start plan, marked rules, allowed scales and orientations, and lift heights. Enumerate geometric subshape matches under rotation, translation, and scaling. Use a scoped draw only for an unlocked choice among valid matches.
- **Presence.** Trace at least one nonidentity transformed match and replacement. Include recursion and an explicit marker-removal terminal rule, keeping the terminal shapes. Assert that the completed plan has no active markers and that its valid rings produce the measured 3D massing.
- **Boundary and non-goal.** A marked shape with no admissible match reports a stalled derivation. The first model covers planar matching, with general 3D subshape matching outside scope.
- **Budget and order.** Cap inspected matches and committed rewrites. Order by rule ID, marker ID, and the ordered IDs defining the transform. Exhaustion with active markers fails.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with the transformed match and marker-removal probe on the 12-case sheet.

## CGA++

- **Issue and reference.** [#251](https://github.com/dweigend/city-design-system/issues/251), CGA++ card. Michael Schwarz and Pascal Müller, _Advanced Procedural Modeling of Architecture_, ACM Transactions on Graphics, 2015. [Author publication](https://michael-schwarz.com/research/publ/2015/cgapp/).
- **Layer and pillar.** B, `world` for coordination across buildings, using existing height bands, local frames (GRID-10), and port fitting.
- **Inputs and seed.** `generate(seed, params)` takes two or more addressed buildings, shared datums, frame poses, and allowed bridge, deck, or tube links. Sample unlocked compatible link choices. Resolve elevations in world space before fitting. The corrected sheet follows CGA++ Figure 10, distributing gross floor area, shifting floors, and querying another tower before placing level bridges.
- **Presence.** Check the L1 datum at both ends of a fitted link between distinct buildings. Measure the intended shared elevation and actual endpoint heights within the named vertical tolerance, then check apertures and clearance.
- **Boundary and non-goal.** If the buildings share no legal landing datum, report failed fit. The proof covers datum coordination and does not implement the full CGA++ language.
- **Budget and order.** Bound datum candidates and fit attempts. Rank compatible pairs by authored datum priority and ordered building and port IDs. Reject failed fits without retry draws.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with a genuine equal-height link in each variant and bridge, deck, and tube cases across the sheet.

## Boundary Tiling / Wang Tiles

- **Issue and reference.** [#252](https://github.com/dweigend/city-design-system/issues/252), Boundary Tiling card. Michael F. Cohen, Jonathan Shade, Stefan Hiller, and Oliver Deussen, _Wang Tiles for Image and Texture Generation_, SIGGRAPH, 2003. The Stålberg irregular-grid connection is tracked with the Townscaper quads in [#216](https://github.com/dweigend/city-design-system/issues/216). [Wang tile paper](https://doi.org/10.1145/1201775.882265).
- **Layer and pillar.** E, `domain` for edge-labeled tile assignment on an addressed patch. Scene projects tile roles onto facade, roof, or ground surfaces.
- **Inputs and seed.** `generate(seed, params)` takes eight tile definitions, an oriented patch carrier, boundary labels, and tile eligibility. A stream scoped to the decision cell selects among eligible tiles in stable order.
- **Presence.** Verify full patch coverage and compatible labels on every interior edge and every prescribed boundary. On each sized acceptance patch, test for any nontrivial repeating translation period over the declared period range and minimum overlap; **any detected nontrivial translation period within those limits fails the variant**. Report the tested limits and period check result, and pair the suite with a known periodic control patch that triggers this failure as a negative regression check.
- **Boundary and non-goal.** Contradictory boundary labels produce an unsatisfied result. The finite patch probe makes no claim about whether the tile set admits periodic tilings of the infinite plane.
- **Budget and order.** Bound cell count, candidate evaluations, and any backtracks. Traverse cells and eligible tile IDs canonically. Exhaustion reports failure without relaxing edge labels.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with edge matching and the finite patch repetition probe.

## Discrete Aggregation / Wasp

- **Issue and reference.** [#253](https://github.com/dweigend/city-design-system/issues/253), Wasp / Discrete Aggregation card. Andrea Rossi and Oliver Tessmann's 2017 discrete design work underlies the Wasp toolkit. Related contracts include [ports #152](https://github.com/dweigend/city-design-system/issues/152), [organic grammars #211](https://github.com/dweigend/city-design-system/issues/211), and [polyhedral docking #160](https://github.com/dweigend/city-design-system/issues/160). [Wasp project and bibliography](https://github.com/ar0551/Wasp/blob/main/README.md).
- **Layer and pillar.** B, `world` for port compatibility, placement, collision checking, and growth guidance in one assembly.
- **Inputs and seed.** `generate(seed, params)` takes part definitions, typed sockets, a permitted connection table, starter part, and curve or scalar-field guidance. Seeded choices use the frontier identity and authorized candidates in canonical order.
- **Presence.** Require a nontrivial connected aggregate. Every added part joins by a permitted typed pair and passes pose-space collision checks. Probe curve and field guidance against the recorded eligible scores across the sheet. The corrected illustration reports two part types and 200 collision-tested placements under a typed rule table.
- **Boundary and non-goal.** A candidate with the right port types that intersects another body is rejected. An exhausted frontier before the requested count fails. The assembly test supplies no structural certification.
- **Budget and order.** Cap accepted parts and proposals, including rejected collisions. Rank by guidance score, then frontier socket, part definition, and candidate socket IDs for equal scores.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with connected growth, collision rejection, and both guidance modes represented.

## Graph Grammar Rewrite

- **Issue and reference.** [#254](https://github.com/dweigend/city-design-system/issues/254), Graph Grammar card. Paul Merrell, _Example-Based Procedural Modeling Using Graph Grammars_, ACM Transactions on Graphics, 2023. [Author paper](https://paulmerrell.org/wp-content/uploads/2023/08/ProcModelUsingGraphGram.pdf).
- **Layer and pillar.** B, `domain` for generative rewriting of an embedded adjacency graph. World adapts output to massing through the existing graph evaluator. [#187](https://github.com/dweigend/city-design-system/issues/187) tracks node authoring.
- **Inputs and seed.** `generate(seed, params)` takes an embedded start graph, replacement rules, and boundary correspondence. Pick an unlocked admissible rule and match from stable candidates. Carry the original boundary references to the replacement. The corrected sheet depicts double-pushout rewriting, with the shared interface I in L ← I → R.
- **Presence.** Trace at least one interior adjacency change with the same ordered boundary IDs, external incidences, and embedding at the join. Check that the resulting outline stays simple and planar.
- **Boundary and non-goal.** Reject a replacement with an unmatched boundary or crossing edge. Editing the execution graph alone supplies no generative rewrite.
- **Budget and order.** Bound match expansions and committed rewrites. Enumerate by rule ID and matched node IDs in rule order. Use the same order for equal-ranked proposals.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with boundary preservation, interior change, and a planar outline.

## Architectural L-System

- **Issue and reference.** [#255](https://github.com/dweigend/city-design-system/issues/255), L-System card. Yoav I. H. Parish and Pascal Müller, _Procedural Modeling of Cities_, SIGGRAPH, 2001. Vegetation grammar belongs to [#198](https://github.com/dweigend/city-design-system/issues/198). [Conference paper](https://people.eecs.berkeley.edu/~sequin/CS285/PAPERS/Parish_Muller01.pdf).
- **Layer and pillar.** B, `domain` for architectural massing from parallel productions.
- **Inputs and seed.** `generate(seed, params)` takes a start box, production weights and constraints, and generation limits. Each generation reads the previous symbol sequence. Scope seeded choices by generation and symbol lineage. The corrected sheet follows Parish and Müller §4.2 with a bounding-box axiom and stochastic rules per building type.
- **Presence.** Trace multiple generations using extrude, shift, branch, and terminate. Check that siblings read the same predecessor, newly emitted symbols wait until the next generation, and terminal geometry stays within the allowed envelope.
- **Boundary and non-goal.** If a branch hits a parcel boundary, apply a legal terminating production or reject the derivation. The method covers building massing. Street networks and vegetation have their own generators.
- **Budget and order.** Cap generations, symbol count, and candidate expansions before committing a generation. Traverse by symbol lineage and order choices by production ID.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with the parallel derivation and architectural geometry probe.

## Form Finding / Cable-Membrane Equilibrium

- **Issue and reference.** [#256](https://github.com/dweigend/city-design-system/issues/256), Form Finding card. Gennaro Senatore and Daniel Piker, _Interactive real-time physics: An intuitive approach to form-finding and structural analysis for design and education_, Computer-Aided Design, 2015. [Paper](https://doi.org/10.1016/j.cad.2014.02.007).
- **Layer and pillar.** C, `domain` for pinned-net equilibrium. World supplies supports and load cases for shells, canopies, or membranes.
- **Inputs and seed.** `generate(seed, params)` takes a 16×16 cable net, pins, loads, rest lengths or force densities, and solver settings. Seed only unlocked setup values. Declare the numerical method, such as dynamic relaxation or force density, and replay the solve without further draws.
- **Presence.** Check that every pin stays at its target, the net has a measurable deformation under load, and the maximum free-node force residual in newtons meets the named tolerance. Replay the geometry and residual trace.
- **Boundary and non-goal.** Reject an unsupported mechanism or a solve that misses the residual bound. This proof covers equilibrium under the declared loads. It supplies no load rating.
- **Budget and order.** Cap iterations or linear solver work and visit nodes and edges by stable ID for accumulation. Use a fixed stopping criterion and report work and residual on failure.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with the pin, deformation, residual, and replay probes. [#203](https://github.com/dweigend/city-design-system/issues/203) records an illustration pilot.

## Facade Grammar Inference

- **Issue and reference.** [#257](https://github.com/dweigend/city-design-system/issues/257), Facade Grammar card. Pascal Müller, Gang Zeng, Peter Wonka, and Luc Van Gool, _Image-based procedural modeling of facades_, ACM Transactions on Graphics, 2007. The issue also references the PILOT hybrid rule-sheet workflow and NEST3 face-local bays. [Author-hosted paper](https://peterwonka.net/Publications/pdfs/2007.SG.Mueller.ImagebasedProceduralModelingOfFacades.print.pdf).
- **Layer and pillar.** E, `domain` for inference and evaluation on face-local patches. Pass normalized pixel data into the headless entry. Scene projects the resulting roles.
- **Inputs and seed.** `generate(seed, params)` takes a rectified raster fixture, extraction settings, and target face dimensions. Detect repetition and split lines in stable pixel order. The corrected sheet uses mutual-information repetition detection followed by split-line discovery and tile refinement. Use the seed for unlocked target-size choices, with fixed-image inference consuming no draws.
- **Presence.** Trace detected repeats and split lines to an emitted rule. Reapply it to at least one size different from the source and verify bay repetition, coverage, and split alignment in the target face frame.
- **Boundary and non-goal.** An image with insufficient repeated evidence reports failed inference. The first proof takes a rectified facade and leaves full 3D reconstruction and perspective correction outside scope.
- **Budget and order.** Cap pixels, candidate splits, and inference passes. Break equal scores by axis, pixel position, and candidate ID.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with an inferred rule exercised at changed sizes. Keep #257 in the catalog even though the band 12 issue list omits it.

## Floor Plan Synthesis

- **Issue and reference.** [#258](https://github.com/dweigend/city-design-system/issues/258), Floor Plan Synthesis card. Paul Merrell, Eric Schkufza, and Vladlen Koltun, _Computer-Generated Residential Building Layouts_, ACM Transactions on Graphics, 2010. [Paper](https://doi.org/10.1145/1866158.1866203).
- **Layer and pillar.** B, `world` for room program, geometric search, and adaptation to the slot/body model. Keep a single-room geometry rule in `domain` if needed.
- **Inputs and seed.** `generate(seed, params)` takes a room program graph, room size bounds, access and adjacency requirements, a buildable region, and objective settings. Use scoped draws for the starting arrangement or proposal schedule. Pass the optimized room layout and opening intent to the slot/body model. The corrected sheet uses wall slides, room swaps, and annealed Metropolis acceptance.
- **Presence.** Check that accepted moves or swaps contribute to the output, the external outline is derived from the optimized room union, required room adjacencies and access hold, and opening intent resolves on the corresponding boundaries.
- **Boundary and non-goal.** An infeasible program within the buildable region reports failure. The first proof excludes code-compliance certification and does not assume an authored final outline.
- **Budget and order.** Cap evaluated moves and swaps, with a fixed objective evaluation order. Break equal scores by the ordered room IDs and move or swap key. Keep rejection in the deterministic proposal trace.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with the room graph, optimized outline, and slot/body opening probe.

## Topology Optimization / SIMP

- **Issue and reference.** [#259](https://github.com/dweigend/city-design-system/issues/259), Topology Optimization card. The issue names Groen and links to [structure #204](https://github.com/dweigend/city-design-system/issues/204). Erik Andreassen, Anders Clausen, Mattias Schevenels, Boyan S. Lazarov, and Ole Sigmund give a SIMP reference in _Efficient topology optimization in MATLAB using 88 lines of code_, Structural and Multidisciplinary Optimization, 2011. Peter Dørffler Ladegaard Jensen, Ole Sigmund, and Jeroen P. Groen also use a SIMP benchmark in _De-homogenization of optimal 2D topologies for multiple loading cases_, Computer Methods in Applied Mechanics and Engineering, 2022. [SIMP paper](https://doi.org/10.1007/s00158-010-0594-7), [Groen benchmark paper](https://doi.org/10.1016/j.cma.2022.115426).
- **Layer and pillar.** C, `domain` for the density solve. World composes loads, supports, and contour-derived bracing, piers, or exoskeletons.
- **Inputs and seed.** `generate(seed, params)` takes the discretized design region, loads, supports, volume fraction, penalty and filter settings, and contour threshold. Scope any unlocked initial choices. Run the fixed-configuration solver without randomness. The corrected illustration reports a SIMP baseline with penalty 3, filtering, optimality-criteria updates, and contour threshold ρ = 0.5.
- **Presence.** Require a nonuniform computed density field within the declared range and volume bound. Measure objective and solve convergence. Verify that contour geometry comes from the field at the named threshold and retains a path from applied load regions to supports.
- **Boundary and non-goal.** An underconstrained load case or failed solve gives an explicit failure. Contour connectivity checks support the study and supply no fabrication approval.
- **Budget and order.** Bound elements, optimization iterations, and inner solve work. Process element IDs in stable order and specify a consistent contour saddle rule and equality policy at the threshold.
- **Acceptance.** Apply the [shared gate](#shared-contract-and-acceptance) with the computed density, contour provenance, and load-to-support probe.

## Sibling methods

### Split Grammar

The original [#199](https://github.com/dweigend/city-design-system/issues/199) brief specifies axis split by weights or repeat size, closed children, stable child references and explicit parent mapping. Its `extract-components` operation reads oriented roof, floor, side, street, and seam faces in address order. The later issue comment tracks the open repeat-split language. The corrected illustration uses START, F, W, KS, and WIN symbols with seven levels of split and repeat to terminals. Use a fixed axis, ratios or repeat step, and source solid for replay. Bound child count and order runs by the oriented split axis and source address. Probe positive-volume partitions, volume conservation, outward winding, and stable child mapping. Reject a collapsed split. The scope is partitioning an addressed shape. [Peter Wonka et al., _Instant Architecture_, ACM Transactions on Graphics, 2003](https://asu.elsevierpure.com/en/publications/instant-architecture-2/).

Pillar B, `domain`; compose through `world/architecture-graph`. The original #199 brief calls for a flat, complex, and tower Form study, fixed examples, and desktop/mobile evidence. Its later scope follows B1–B8 in the revised catalog. Use the [shared integration gate](#shared-contract-and-acceptance) as the common proof target when the method is enrolled in #226.

### CGA Shape

The original [#199](https://github.com/dweigend/city-design-system/issues/199) brief also specifies composition of split and extraction with planar offset, normal or Z extrusion, and flat, shed, gable, or hip roofs. The corrected illustration shows scope P, X, Y, Z, S, a mass formed from three primitives, face components by front, side, and top role, then repeat and inset. Local frames landed with GRID-10 and #228. Scope, component-by-role, and repeat-split language remain open per #199. Use an addressed solid and explicit operation parameters. Bound faces and operation count, and replay local frames, address order, and the ordered rule path. Probe a measured setback and a closed outward-wound roof on its intended face. Reject a collapsed or self-intersecting offset. This package covers the initial form operations. [Pascal Müller et al., _Procedural modeling of buildings_, ACM Transactions on Graphics, 2006](https://doi.org/10.1145/1179352.1141931).

Pillar B, `world` for the graph composition. Keep the #199 Form study as an original brief and follow its later scope for implementation. Use the [shared integration gate](#shared-contract-and-acceptance) as the common proof target when enrolled in #226.

### Model Synthesis / WFC

[#240](https://github.com/dweigend/city-design-system/issues/240) parks the two-level approach. Fix the global figure with bands and frames first, then test adjacency pairs or overlapping patterns inside it. Preserve the seed, tile set, adjacency rules, canonical cell and pattern order, and any block-wise resynthesis limits. The corrected sheet derives adjacency from a sample and uses overlapping blocks, arc consistency, and explicit contradiction rejection. Bound propagation and resynthesis work. Probe valid neighborhoods, preserved upper bands, and diversity. A contradictory region reports failure. Local consistency alone leaves global form unproved. [Paul Merrell, _Example-Based Model Synthesis_, I3D, 2007](https://paulmerrell.org/model_synthesis.pdf), [Maxim Gumin, _WaveFunctionCollapse_](https://github.com/mxgmn/WaveFunctionCollapse).

Pillar B, `world` for global figure plus local synthesis. Band 12 records th-14 control 9/12, pairs 7/12, and overlapping patterns 5/12. #240 reports fragmented pair-rule forms and lost upper bands with diversity zero in the overlapping-pattern run. Preserve th-05 for air and interlocking and th-24 for docking. The [shared integration gate](#shared-contract-and-acceptance) remains a target for resumed work.
