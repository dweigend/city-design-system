# House A · Rule sheet

## Orientation & composition summary

The front faces negative Y. X increases from left to right on the front elevation and Z rises from the ground. Read the building from above and in front of its left corner so the large blank rose return and the two pierced navy faces are visible together. The dimensions below reconstruct the proportions of the visible elevations. The hidden rear and right elevations are modeled as plain continuations.

The dominant mass is a deep rose workshop on an exposed concrete plinth. Its large white studio grid is the main opening. A narrower navy tower rises at the workshop’s right edge and projects toward the viewer, exposing a west return. The tower repeats a vertical row of round lights on its front and west faces. The narrow, tall recess behind the west row begins above the rose roof. The mint wing stands to the right of the tower, recessed to the workshop’s front plane. Its deep rectangular loggia sits above the arched entrance. A mustard box sits back in the rose roof and presents a horizontal dark slit. A second mustard accent, the solid stair, rises left to right in front of the composition and turns onto the mint threshold via a flat landing.

In Clark & Pause terms, structure reads as three stacked plaster volumes bearing on a common concrete base. The tower and stair are additive. Roof trays, the roof pocket, the loggia, and the openings are subtractive. Repetition and local axial symmetry order the grid and lights. The whole composition is asymmetric. The stair leads to the mint entry while the corner tower marks the junction between workshop and entry wing.

## 1 · Derivation sequence

1. **Set the levels.** Start with ground, the exposed plinth, and the entrance threshold. Derive the roof levels and the intermediate levels from the storey datum. The tall entrance variant shifts the elevated datum system together.
2. **Place the three primary masses.** Build a single concrete plinth with the union of their footprints. Set the rose and mint fronts flush. Bring the navy front forward by `towerProjectionM`. Join the rose and navy at the rose east face and the navy and mint at the tower east face.
3. **Form the roofs and insert the roof box.** Subtract a rectangular tray from the top of each plaster mass, leaving an integral parapet. Cut a deeper seat into the rose tray. Set the mustard box on the bottom of the seat, retaining an open shadow gap on all four sides. Cut a tray into the mustard cap.
4. **Lay out face frames.** Use the rose front bay axes, both navy light axes, the upper navy west slot axis, the mint front axis, and the mustard front axis. The equations give each bay’s bounds and the levels it occupies. Treat the other facades as blank.
5. **Make the openings in their hosts.** Recess the white studio grid into the rose. Cut matching portholes on the two tower faces, a tall narrow navy recess, the mint arch and loggia, and the horizontal mustard roof-box slit. Opening extents come from the frames below.
6. **Build the exterior circulation.** Start the mustard stepped wedge on the ground. Run it in positive X along the tower front. Attach the flat landing at the high end. Extend that landing in positive Y to the mint door. Fit the thin steel guard around the exposed sides, with the mint threshold open.
7. **Finish by role.** Use matte plaster for the colored masses and stair, concrete for the continuous base, white for the window grid and light rims, steel for the guard, and charcoal for the backs of the deep cuts. Set the glass behind the rims and mullions.

## 2 · Named relations

| ID | Predicate and named operands | Intent |
| --- | --- | --- |
| R1 | **on-level** · ground, `plinthZ`, `thresholdZ`, `capZ(k)`, `trayZ(k)` · `levelElevationsM` | L1 fixes exterior horizontal datums, including both the roof tray floor and parapet cap, on the full or half storey system. |
| R2 | **flush-with** · rose front, mint front · `frontY`, `toleranceM` | L5 gives the studio and entrance wing a shared front plane. |
| R3 | **margin** · navy front from `frontY` · `towerProjectionM`, `minReadableOffsetM` | L5 makes the tower projection large enough to expose the west face as a distinct strip. |
| R4 | **rests-on** · plinth and exterior stair assembly on `groundZ`; primary bodies on `plinthZ` over `primaryFootprints` | L6 defines full-area bearing for the masses and grounded support for both parts of the stair assembly. |
| R5 | **inserted-in** · roof box in `seatBounds`; face fittings in `openingBounds` | L6 gives the roof box bearing at `seatZ` and fixes the recess fittings to their host reveals or backs. |
| R6 | **margin** · roof box from `seatBounds` · `shadowGapX`, `shadowGapY`, `minReadableOffsetM` | L5 keeps the shadow gap legible on all four sides. |
| R7 | **on-axis** · opening centers, `faceAxes` · `toleranceM` | L3 places every aperture on its declared horizontal face axis in the elevation. |
| R8 | **margin** · `openingBounds` from host edges and neighboring projections · `openingEdgeMarginM`, `thresholdZ` | L2 retains the full reveal around every opening, with the door sill at its walkable floor as the sole boundary contact. |
| R9 | **repeat** · `studioAxes`, `studioBayPitchM`; `portholeAxes`, `portholeLevels`, `storeyHeightM` | L4 repeats the studio bays at one pitch and aligns both porthole columns on identical levels. |
| R10 | **centred-in** · mint openings and roof-box slit in `mintFrame` and `boxFrame` | The entry stack and slit each have a shared or local centerline. |
| R11 | **equal-to** · corresponding exterior straight-edge coordinates to `edgeGrid` lines or matching registered reveal planes · `toleranceM`, `minReadableOffsetM` | L5 puts parallel macro edges in common planes or separates them by a full grid interval. |
| R12 | **on-level** · first tread, `groundZ`; landing and door sill, `thresholdZ` | L1 and L7 set the two ends of the exterior climb. |
| R13 | **lands-on** · flight endpoint, `landingBounds`; landing door edge, `doorSillSegment` · `thresholdZ`, `toleranceM` | L7 gives a continuous path across matching elevations and through the arch in plan. |

## 3 · Parameter table

### Class 1 · House Facts (Hauspass)

| Fact | Base value |
| --- | --- |
| `roseCapLevel` | 3 |
| `roseBayCount` | 1 |
| `roseBayUnits` | 8 |
| `roseDepthUnits` | 12 |
| `towerPlanUnits` | Width 4, front projection 3, rear reach 4 |
| `mintPlanUnits` | Width 6, depth 6 |
| `mintMinCapLevel` | 3 |
| `handedness` | +1, with the entry to the right |
| `layoutSeed` | 1 |
| `finishRoles` | Workshop rose, tower navy, entry mint, roof box and stairs mustard, base concrete, grid and porthole rims white, guard steel, recess backs charcoal |
| `faceProgram` | Rose front studio grid, navy front and west porthole columns, navy upper west slot, mint front door and loggia, mustard front slot, exterior flight leading from the rose side to the mint door |

### Class 2 · Style Constants (Config)

| Name | Value |
| --- | --- |
| `openingEdgeMarginM`, `minReadableOffsetM`, `toleranceM` | 0.60 m, 0.50 m, 0.05 m |
| `storeyHeightM`, `gridStepM` | 3.00 m, 0.75 m |
| `plinthRiseM`, `trayDropM`, `entranceRiseExtraM` | 1.50 m, 1.50 m, 0.75 m |
| `parapetThicknessUnits`, `shadowGapUnits`, `seatDropUnits` | 1, 1, 1 |
| `portholeRadiusM`, `portholeRimM` | 0.375 m, 0.055 m radial ring width |
| `stairWidthM`, `maxRiserM` | 1.50 m, 0.19 m |
| `railHeightM`, `railSectionM`, `railPostPitchMaxM` | 0.75 m, 0.025 m square, 0.32 m |
| `studioMullions`, `studioBarM` | 3 internal vertical bars and 3 internal horizontal bars, 0.045 m white frame and bars |
| `revealBacksetM`, `glassSetbackM` | 0.02 m solid left behind a standard recess, 0.02 m between the glass and its immediately adjacent backing plane |

### Class 3 · Derived Measures (Formeln)

**Notation and datums.** All formulas give the canonical assembly before mirroring. Let `H = storeyHeightM`, `g = gridStepM`, `u = widthScale × g`, `frontY = 0`, and `groundZ = 0`. Use `widthScale = 1` and `entryShift = 0` in the base. Define `levelElevationsM(0) = groundZ` and `levelElevationsM(k) = k × H + entryShift` for positive integer and half-integer indices. Then `plinthZ = levelElevationsM(0.5)`, `thresholdZ = levelElevationsM(1)`, `capZ(k) = levelElevationsM(k)`, `trayZ(k) = levelElevationsM(k - 0.5)`. Here `plinthRiseM = trayDropM = H ÷ 2`. Set `n = roseCapLevel`, `t = n + 1`, `m = max(mintMinCapLevel, n)`. A cap and its tray floor are separate datums.

**Footprints and height.** Let `P = roseBayUnits × u`, `a = roseBayCount × P`, `b = a + towerPlanUnits.width × u`, and `c = b + mintPlanUnits.width × u`. Use `towerProjectionM = towerPlanUnits.frontProjection × g`. Intervals below are closed envelope bounds. Shared boundaries are joined with no double material or seam.

| Assembly | X interval | Y interval | Z interval |
| --- | --- | --- | --- |
| Rose | `[0, a]` | `[frontY, roseDepthUnits × g]` | `[plinthZ, capZ(n)]` |
| Navy | `[a, b]` | `[-towerProjectionM, towerPlanUnits.rearReach × g]` | `[plinthZ, capZ(t)]` |
| Mint | `[b, c]` | `[frontY, mintPlanUnits.depth × g]` | `[plinthZ, capZ(m)]` |
| Concrete base | Union of the three `primaryFootprints` above | Same union | `[groundZ, plinthZ]` |
| Roof box | `[2u, 6u]` | `[boxFrontY, boxFrontY + 4g]` | `[seatZ, capZ(n + 0.5)]` |

For each plaster body, including the roof box, subtract its tray from `trayZ(k)` through its cap. Inset the footprint by `parapetThicknessUnits × u` on its X sides and `parapetThicknessUnits × g` on its Y sides. Use `2 × parapetThicknessUnits × g` for the mint front inset to keep a solid reveal behind the top loggia. Use that body’s cap index for `k`. Keep the rim in the same solid as its host. The box always uses the first rose bay. Set `boxFrontY = (4 + layoutSeed) × g`, `seatZ = trayZ(n) - seatDropUnits × g`, `shadowGapX = shadowGapUnits × u`, and `shadowGapY = shadowGapUnits × g`. Expand the box footprint by these two gaps to make `seatBounds`. Cut that footprint from the rose tray floor to `seatZ`, then bear the entire box footprint on `seatZ`. The open annulus at the bottom of the tray forms the shadow gap. If a collar edge coincides with an inner rim face, share that plane and retain the rim.

**Face frames and aperture extents.** Front frames use horizontal coordinate X, plane Y at the listed front, and inward depth +Y. The navy west frame uses horizontal coordinate Y, plane `X = a`, and inward depth +X. All frames use absolute Z vertically. Each row declares its own axis in the horizontal face direction. For circles, the bounds used for clearance are the centered square of side `2 × portholeRadiusM`.

| Opening and host plane | Frame bounds and axis | Opening bounds |
| --- | --- | --- |
| Studio grid, rose front | For each bay `i = 0 … roseBayCount - 1`, X `[iP, (i + 1)P]`, axis `(i + 0.5)P`, Z `[plinthZ, capZ(n)]` | X `[iP + u, (i + 1)P - u]`, Z `[plinthZ + 2g, trayZ(n)]` |
| Navy front portholes | X `[a, b]`, axis `(a + b) ÷ 2`, Z `[plinthZ, capZ(t)]` | Circle centered on that axis at each `portholeLevels(j)` |
| Navy west portholes | Y `[-towerProjectionM, frontY]`, axis `(frontY - towerProjectionM) ÷ 2`, Z `[plinthZ, capZ(t)]` | Circle centered on that axis at each `portholeLevels(j)` |
| Navy west slot | Y `[frontY, towerPlanUnits.rearReach × g]`, axis `2g`, Z `[capZ(n), capZ(t)]` | Y `[g, 3g]`, Z `[capZ(n) + g, capZ(t) - g]` |
| Mint arched door | `mintFrame` X `[b, c]`, axis `(b + c) ÷ 2`, Z `[thresholdZ, capZ(2)]` | X `[b + 2u, c - 2u]`, Z `[thresholdZ, thresholdZ + 3g]` |
| Mint loggia | Same X frame and axis, Z `[capZ(k) - g, capZ(k + 1)]` for `k = 2 … m - 1` | X `[b + u, c - u]`, Z `[capZ(k), capZ(k) + 2g]` |
| Mustard slot, box front | `boxFrame` X `[2u, 6u]`, axis `4u`, Z `[seatZ, capZ(n + 0.5)]` | X `[3u, 5u]`, Z `[capZ(n) - g, capZ(n)]` |

`portholeLevels(j) = levelElevationsM(1.5 + j) + g ÷ 2` for `j = 0 … n - 1`. The rose individual bay axes are `studioAxes`, and `studioBayPitchM = P`. The mint loggia starts on the internal storey line of a continuous face and has a lower reveal of one interval inside its aperture bay. The mint door has a semicircular head inside its rectangle. Use the door axis as the arch center X and place the springline one half door width below the specified top. Keep both jambs straight down to the sill.

Cut through the stated silhouette in the face plane. Standard recess depth is one normal grid interval minus `revealBacksetM`, with normal interval `g` for front cuts and `u` for west cuts. Make the mint loggia `2g - revealBacksetM` deep so its mint side walls and backing are visible and separate from the tray cut. Use charcoal deeper backing in the studio, arched door, portholes, tower slot and box slot. Use the studio grid primitive with four equal clear bays and rows between the outer frames. Divide the clear inner width and height into four equal pane openings after deducting the internal bars. Fit glazing just ahead of the backing by `glassSetbackM`. Ring each porthole inside its stated radius and fill it with a dark disc behind the rim. Use the standard recess for the arched door opening, with the cut following the arch silhouette across the entire depth. Keep the two slots rectangular with crisp, deep reveals.

**Stair and landing.** Set `stairTailX = a - 3u`, `stairHeadX = b + u`, `stairInnerY = -towerProjectionM`, `stairOuterY = stairInnerY - stairWidthM`. The wedge footprint is X `[stairTailX, stairHeadX]` by Y `[stairOuterY, stairInnerY]`. The flat `landingBounds` are X `[stairHeadX, c - u]`, Y `[stairOuterY, frontY]`, Z `[groundZ, thresholdZ]`. The wedge is solid below its treads. Set `riserCount = ceil(thresholdZ ÷ maxRiserM)`, `treadRun = (stairHeadX - stairTailX) ÷ riserCount` and `riserM = thresholdZ ÷ riserCount`. Tread interval `i` runs from `stairTailX + i × treadRun` to `stairTailX + (i + 1) × treadRun` at `i × riserM` for `i = 0 … riserCount - 1`. The final riser is at `stairHeadX` and meets the flat landing across the full flight width. The `doorSillSegment` is the door’s X interval at `Y = frontY` and `Z = thresholdZ`. It lies on the landing’s rear boundary. There is one grid interval of landing beyond either jamb.

Run the guard along the outer stair edge, continuing horizontally along the landing’s outer edge. Return it on the landing’s east edge and on the portion of its west edge from `stairInnerY` to `frontY`. The outboard guard follows a straight grade line from ground to `thresholdZ` with its top `railHeightM` above that line. The returns’ tops are `railHeightM` above the landing. Mount the outboard guard on the walking surface with the steel section extending outward from the edge. Mount the two returns so their inner surfaces meet the landing edge plane. Put posts at rail endpoints and at equal plan intervals using `ceil(segment plan length ÷ railPostPitchMaxM)` intervals per segment. Attach posts to the solid wedge or landing. The guard follows the stair and landing edges without crossing the door sill.

**Fit checks.** `edgeGrid` uses spacing `u` in X and `g` in Y. Z uses `g`, including the shifted datum because `entryShift` is a whole grid interval. Compare parallel exterior envelope edges and straight aperture outlines on these grids, ignoring the subdivisions within a detail assembly such as steps, mullions and guard posts. An arched head and the round porthole outline are curved. Their jambs or host openings belong to the face layout. Where a recess back plane participates in an envelope comparison, it is within `revealBacksetM` of its corresponding grid plane. Even with offsets in opposite directions, common planes remain within `0.04 m`, and neighboring registered planes are at least `0.56 m` apart at minimum width. The solid abutments and the exact opening axes give L3 and L6 without shims or independent offsets.

For L2, check projections of adjacent construction that reaches the opening’s face, as well as the actual host outline. The rose grid has at least one plan interval from the tower and two vertical intervals from top and bottom. Even at minimum width, the navy front light has `2u - portholeRadiusM = 0.825 m` to either side. The navy west light’s nearest edges to the front corner and rose overlap strip are each `0.75 m` away. Both rows keep `0.75 m` below the cap and put their lowest aperture edge `0.75 m` above the highest landing guard. The west slot retains one interval to the rear face and to the rose cap and seam, with two intervals to the west light outline. The mint door clears the projecting tower by two X intervals and its own upper bay edge by one vertical interval. The threshold is the floor exception, and guards stand at least one X interval clear of the jambs. Each loggia has one X interval to either side and at least one vertical interval to its bay bounds and the door head. The box slit has one X interval to its box sides, two vertical intervals to the cap, and one vertical interval above the rose tray. The box front is at least one Y interval beyond the tower’s rear edge. The roof pocket and tray cuts are inside their hosts and leave the specified integral perimeter.

## 4 · Parametric variant rules

Apply the variant settings to the canonical parameters before deriving geometry. Multiple settings compose across rows for different inputs. For reflection, first derive the full solid assembly and then apply the transform to every body, cut, axis and stair segment. Retain the same finish map.

| Variant | Exact derivation |
| --- | --- |
| `storeys-minus1` | Set `roseCapLevel = 2`. The tower cap becomes level 3 and both light columns shorten to two lights. The rose grid head and the roof box follow the lower tray and seat. The mint cap stays at its minimum of level 3, preserving the entry and loggia stack. |
| `storeys-plus1` | Set `roseCapLevel = 4`. The tower cap becomes level 5 and both light columns gain one light at the top. The taller studio grid retains its four rows. Raise the roof box and tower slot with their respective roof levels. The mint cap becomes level 4, with a second loggia on the same axis above the first. |
| `width-0.8` | Set `widthScale = 0.8`. Recompute every X bound and X-directed offset with `u = 0.60 m`. Keep the round lights at fixed radius. The arch head radius follows the door width. The stair flight, landing and guard runs follow the recomputed X coordinates. |
| `width-1.4` | Set `widthScale = 1.4`. Recompute every X bound and X-directed offset with `u = 1.05 m`. Keep the round lights at fixed radius. The arch head radius follows the door width. The stair flight, landing and guard runs follow the recomputed X coordinates. |
| `extra-bay` | Set `roseBayCount = 2`. Repeat the full studio grid and its bay to the right of the first. The tower, mint wing and stairs follow `a` and `b` by one `studioBayPitchM`. Keep the roof box and its seat in the first bay. |
| `tall-entrance` | Set `entryShift = entranceRiseExtraM`. Raise all positive datums by this amount. Extend the plinth upward from ground, keep the wedge tail at ground, and recompute the treads and guard grade to the raised threshold. |
| `mirrored` | Set `handedness = -1`. Map every X coordinate to `c - X` and reverse each mapped X interval to ascending order. Swap the west and east tower face normals, reverse the flight direction, and retain the same Y and Z values. |
| `seed-2` | Set `layoutSeed = 2`. Move the box, its cuts and its seat one Y interval toward the rear. The expanded seat reaches the inner rear rim exactly, while the box retains one interval of open shadow gap on that side. |

The smallest studio remains `6u` wide and `2g` high. Across both width changes the minimum aperture clearance at a straight reveal is `0.60 m`. Both storey changes retain full plan bearing, including under the roof box and the flight. The shortest flight run is `8u = 4.80 m`. The flight has sixteen equal risers in the base and twenty with the tall entrance. In both cases the last rise terminates at the landing elevation and the landing meets the full door sill. Reflection and the alternate seed preserve those distances and contacts.
