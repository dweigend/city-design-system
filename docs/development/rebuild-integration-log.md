# Rebuild integration log

## Consolidation baseline

The consolidation audit followed these `origin/rebuild` checkpoints on 2026-12-06.

| Commit     | Checkpoint                                              |
| ---------- | ------------------------------------------------------- |
| `66b951a5` | Initial inventory baseline                              |
| `20f8adb3` | Cleanup baseline with restored acceptance checks        |
| `d2c2cd34` | Council handover fixes and Shared Contract Spine landed |
| `d1170c04` | Post-Spine ports and concave plan-grid hardening landed |

The consolidation reduced local worktrees from 97 to 19 and local branches from 132 to 20. The closing inventory counted 13 branches on `origin`, excluding its symbolic HEAD. These are audit snapshot counts.

## Integrated packages

| Source branch                         | Commits on `rebuild` | Landed scope                                                                                                                                                                                                                                             |
| ------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `t3/body-placement-kernel`            | `519101be`           | Paired gravity regression with and without the authored support column. Free-body placement remains open in [#310](https://github.com/dweigend/city-design-system/issues/310).                                                                           |
| `t3/fix-rendered-year-ground-shadows` | `0a760ba8`           | Calibrated Story browser check for walking lanes at the 2030 handover and their absence in early eras.                                                                                                                                                   |
| `t3/city-library-plan-grids`          | `e2158273..d1170c04` | [#216](https://github.com/dweigend/city-design-system/issues/216) added Townscaper quad relaxation, explicit polygons and Cartesian X/Y spacing. Concave-plan regression coverage spans all 14 lattices. The `random-house/1` seed mapping is preserved. |

The three source branches were retired after the selected changes landed.

## Retired branches

| Group or source branch                         | Disposition                                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1 · rebuild ancestors                         | Retired 47 local branches whose tips were already reachable from the cleanup baseline, including `a1-graph-attachments` (`4fe6737f`), `rebuild-a2` (`c523339a`), `fix/306-placement-contact` (`46f3eeb6`) and `fix/307-council-blockers` (`fb0a4d12`).                               |
| C2 · equivalent patches                        | Retired 16 local branches with experimental-lane ancestry or complete patch equivalents. Examples include `t3/consolidate-stage-tests` (`84b02e7e`) and `t3/trim-architecture-module-tests` (`877b87b3`).                                                                            |
| E1 · verified landed or superseded             | Retired 17 local branches at 16 verified tips. Examples include `t3/add-constraint-solver` (`2a32af02`, covered by `50aa3351`), `t3/packed-mesh-batch-arenas` (`77a98e4e`, covered by `541fb1ac`) and `t3/terrain-tsl-field-displacement` (`79054be5`, superseded by `9b57fbf2`).    |
| Six ported lab branches                        | Retired local branches `lab/AIR` (`365426a7`), `lab/NEST` (`34c28179`), `lab/NEST2` (`4e1f0684`), `lab/NEST3` (`f5ff9ea1`), `lab/PEN` (`a2d232bc`) and `lab/ROT-th-03` (`3e9117fb`). See the [library handover](sandbox-library-handover.md#lab-branches) for the ported mechanisms. |
| `t3/object-hatching-stripe-spike` (`4d5b08da`) | Retired after the deliberate NO-GO in [#311](https://github.com/dweigend/city-design-system/issues/311).                                                                                                                                                                             |
| `t3/gpu-row-time-growth-deltas` (`a8e0a85b`)   | Retired after `194a12e0` superseded the GPU-row visibility and rendered-time implementation.                                                                                                                                                                                         |

## Retained branches and open decisions

| Branches                                                                                                                           | Status                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`, `experimente`, `rebuild`                                                                                                   | Retained as the protected release lane, frozen reference lane and active build lane, respectively. See [Git Workflow](git-workflow.md).                                                                                                        |
| `lab/PILOT`, `lab/TOWERS`, `lab/WFC1-th-14`, `lab/th-10`, `lab/th-15`, `lab/th-24`, `lab/04-th-15`, `lab/05-th-15`, `lab/06-th-15` | Retained for library porting under [#186](https://github.com/dweigend/city-design-system/issues/186), [#233](https://github.com/dweigend/city-design-system/issues/233) and [#234](https://github.com/dweigend/city-design-system/issues/234). |
| `t3/height-tier-parceling` (`393da137`)                                                                                            | Parked locally and on `origin` pending an integration decision for [#171](https://github.com/dweigend/city-design-system/issues/171).                                                                                                          |
| `t3/cold-spatial-switches-under-2s` (`5372e84d`)                                                                                   | Parked with local changes. Profile the full switch on current `rebuild` before deciding which optimizations to port.                                                                                                                           |
| `docs/ai-slop-notice`                                                                                                              | [PR #33](https://github.com/dweigend/city-design-system/pull/33) closed under GW-22. The remote branch was deleted. The local branch awaits owner confirmation.                                                                                |

Affected ports remain gated on the owner’s blind th-15 ranking ([#241](https://github.com/dweigend/city-design-system/issues/241)) and the owner decision on the GRID-8 boundary ([#224](https://github.com/dweigend/city-design-system/issues/224)).

## Next library milestones

The Shared Contract Spine and the three post-Spine packages are on `rebuild` at `d1170c04`. The [sandbox library handover](sandbox-library-handover.md) documents the public operations and their acceptance coverage.

- Authoritative non-box prism cuts on body faces in [#316 Slice 2](https://github.com/dweigend/city-design-system/issues/316).
- Free bodies and convex-polyhedron cuts in [#310](https://github.com/dweigend/city-design-system/issues/310).
- One operation set for flat buildings, ensembles and towers in [#233](https://github.com/dweigend/city-design-system/issues/233).
- Addressable voids in [#244](https://github.com/dweigend/city-design-system/issues/244).
- Named load paths for cantilevers and suspended bodies in [#249](https://github.com/dweigend/city-design-system/issues/249).
- Materials, openings, surface grids, color coding, graphic skins and roof occupancy in [#206](https://github.com/dweigend/city-design-system/issues/206).
