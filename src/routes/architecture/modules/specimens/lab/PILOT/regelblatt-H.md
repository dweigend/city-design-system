# House A · Hybrid rule sheet

## Orientation & Composition Summary

Read the front elevation left to right along +X. The front faces −Y, depth runs toward +Y, and +Z rises from ground at z = 0. Put the origin in plan on the west face of the navy slab and use the rose front setback to locate the rest of the front. View from above the front-west corner so the rose west wall, both faces of the navy slab and the roof trays read together.

A broad rose studio is the primary mass. A tall, narrow navy slab intersects its right edge and projects toward the viewer. A mint entrance wing sits behind the slab on the right, with an arched door beneath a square-edged upper loggia. A low concrete plinth follows the studio and slab footprints. A compact mustard roof box interrupts the rose deck. A mustard wedge stair rises to the right past the slab and turns into the mint doorway across a rectangular landing. The studio glazing is a large white grid around dark glass. The slab has paired rows of round steel collars with charcoal centers and a tall recessed west slot. Use charcoal for deep recesses and steel for the slender rail. The west studio wall stays solid, and the rose wall ends in a deep solid pier. The projecting slab, the insertion seams and the open stair make the hierarchy legible in silhouette. FORM-5, FORM-6, FORM-13, FORM-14, MAT-7, MAT-12, MAT-13.

## Section 1 · Derivation Sequence (Ableitungsfolge)

1. Establish ground, the split-level pitch, full-storey increments, the plinth deck, and the datum for each roof assembly and the entrance.
2. Locate the studio, slab and wing by shared plan edges. Form the concrete plinth from the union of the studio and slab footprints and give the wing its own ground bearing.
3. Insert the slab into both hosts with `insertVolume`. Carve the four recessed roof trays. Sink the mustard roof box into the rose tray, cut its shadow pocket and provide a seat under the box.
4. Set the horizontal bay axes and vertical levels in each local face frame. Lay out the duplicate porthole ranks from the same row schedule.
5. Cut the studio glazing recess, the slab slot, roof-box slit and mint openings. Shape the arch within the door rectangle, then fit glazing, collars and liners.
6. Build the stair and landing from the door axis and threshold. Fit the railing and put the ground and door endpoints on the connector.
7. Apply finishes to the volumes, recesses and details. Preserve the distinction between the broad wall masses and the thin grilles and rails.

## Section 2 · Named Relations

Predicates are `on-level`, `on-axis`, `centred-in`, `flush-with`, `margin`, `equal-to`, `repeat`, `rests-on`, `lands-on` and `inserted-in`.

| ID | Relation | Intent |
| --- | --- | --- |
| H1 | `on-level` for `plinthZ`, `thresholdZ` and the four roof assembly levels, using `storeyHeightM` or `levelElevationsM`; tray floors and crests stay within `toleranceM` of their shared assembly level. | A short concrete base and a stepped skyline share one vertical schedule. |
| H2 | `flush-with` for rose east and mint west at `seamX`, rose and mint fronts at `mainFrontY`, and navy and mint backs at `rearY`; `margin` for the navy front at `westExposureM`. | The navy slab separates and binds two masses while exposing a clear strip on its west face. |
| H3 | `inserted-in` for the navy slab into the rose and mint bodies, with `insertionM` at each host. | The thin slab reads as a single piece projecting through the two larger volumes. |
| H4 | `rests-on` for rose and navy on the plinth at `plinthZ`; `rests-on` for plinth, mint and the stair wedge on `groundZ`. | The tray cuts and entrance height changes leave a continuous load path. |
| H5 | `inserted-in` for the roof box at `mainRoof` with `jambM` embedment and `pocketGapM` shadow clearance; the insert `rests-on` its concealed seat. | The mustard box reads as a roof insertion with a shadow line at its foot. |
| H6 | `on-axis` for every opening at its declared `bayAxisCoord`, with `toleranceM`; opening center heights are set by their face levels. | Each opening has a repeatable address in its own façade. |
| H7 | `margin` of at least `openingEdgeMarginM` to each host tangent edge and to the occupied projection of each other body crossing the opening plane. | Solid piers and lintels give every opening room to read. |
| H8 | `centred-in` for studio glazing on `studioAxisX` in each studio bay, with a `jambM` clear pier at the bay's right edge. | The white grid sits toward the intersecting slab and leaves a solid pier to its west. |
| H9 | `repeat` for each porthole rank at `fullStoreyM` pitch, with west and front row centers `equal-to` the same `portholeZ` schedule. | The round apertures turn the corner as paired ranks. |
| H10 | `flush-with` for the navy slot sill and last west porthole crown at `lastPortHighZ`; `centred-in` for the mustard slit at `boxAxisX` with side margins `equal-to` `jambM`. | The tall recess clears the studio roof and the horizontal slit keeps two substantial piers. |
| H11 | `flush-with` for the door and loggia east jamb at `entryRightX`; the loggia west edge has a `margin` of `minReadableOffsetM` from the door west edge. | A shared jamb gives the two mint openings a visible relationship while the loggia remains wider. |
| H12 | `on-level` and `flush-with` for the stair start at `groundZ` and the landing at `thresholdZ`; `lands-on` at `[doorAxisX, mainFrontY, thresholdZ]`. | The stair's ground approach and final turn meet the arch physically. |
| H13 | `flush-with` below `toleranceM` or `margin` of at least `minReadableOffsetM` for the parallel exterior planes compared by L5. | The compared alignments are either deliberate coincidences or visibly separate. |
| H14 | `margin` of `trayRimM` to each roof tray cut, with its crest and floor `on-level` within `toleranceM` of the same assembly level. | A shallow shadowed well keeps the tray visible within the datum tolerance. |

H7 exempts the bottom **host** edge of the door only when the threshold is at its sill and a matching landing datum and connector meet it. L2 still checks every other body's occupied pieces whose normal interval contains the opening plane, including exact contact. For each such body it uses the minimum Euclidean distance across the two tangent axes. The stair is an exterior connector, with the landing in its mesh. Its meeting with the sill is intentional.

## Section 3 · Parameter Table

Box order is `[xmin, xmax, ymin, ymax, zmin, zmax]`. Dimensions are in metres. Rose and mint use the same front plane. On a −Y face use the local coordinates `u = x − host.xmin`, `v = z − host.zmin`, with inward depth along +Y. On the navy −X face use `u = y − host.ymin`, `v = z − host.zmin`, with inward depth along +X. The formulas give world positions so a local coordinate is recovered by subtracting the frame origin. For L3, publish `axisKind: 'x'` on −Y openings, `axisKind: 'y'` on −X openings and the matching world `bayAxisCoord`. The vertical center is independently fixed by the row or sill and head formulas.

### Class 1 · House Facts (Hauspass)

| Parameter | Value | Role |
| --- | --- | --- |
| `mainStoreys` | 3 | Base full storeys counted from ground to the rose roof assembly and base number of porthole rows per face. |
| `mainWidthInModules` | 6 | Studio frontage width before adding bays. |
| `mainDepthM` | 7.25 | Studio depth along Y. |
| `towerWidthInModules` | 2 | Slab width between the two wings. |
| `wingWidthM` | 4.25 | Mint frontage width. |
| `westExposureM` | 1.75 | Exposed navy west strip ahead of the rose front. |

```js
const mainStoreys = 3;
const mainWidthInModules = 6;
const mainDepthM = 7.25;
const towerWidthInModules = 2;
const wingWidthM = 4.25;
const westExposureM = 1.75;
```

### Class 2 · Style Constants (Config)

| Parameters | Values and roles |
| --- | --- |
| `groundZ`, `storeyHeightM`, `fullStoreyM` | Ground is zero. The checker pitch is 1.25 m, a split level. A full architectural storey and the porthole pitch are twice it. |
| `openingEdgeMarginM`, `minReadableOffsetM`, `toleranceM` | 0.6 m minimum required clearance, 0.5 m minimum readable offset, 0.05 m check tolerance. |
| `jambM`, `rimHalfM`, `trayRimM`, `pocketGapM` | Layout margin is half a split level. Roof relief is twice the half-lip. The tray rim and insertion pocket have their own horizontal widths. |
| Aperture constants | Studio glazing takes the stated share of the bay left after reserving two jambs. Each other aperture uses the stated reveal depth and profile. |
| Stair constants | A maximum riser sets the integer count. Flight run scales with rise. Landing side clearance is measured from the arch jambs. |
| Variant constants | Scale only the rose frontage for a width variant. The tall entrance uses a separate lift above the grounded concrete and mint masses. |

```js
const groundZ = 0;
const storeyHeightM = 1.25;
const fullStoreyM = 2 * storeyHeightM;
const openingEdgeMarginM = 0.6;
const minReadableOffsetM = 0.5;
const toleranceM = 0.05;
const jambM = storeyHeightM / 2;
const rimHalfM = 0.045;
const trayRimM = 0.3;
const pocketGapM = 0.2;
const studioGlazingShare = 0.7;
const studioSillRiseM = 0.75;
const studioRevealM = openingEdgeMarginM;
const studioGridColumns = 4;
const studioGridRows = 4;
const mullionM = 0.04;
const portRadiusM = minReadableOffsetM / 2;
const portRevealM = 0.2;
const navySlotWidthM = studioSillRiseM;
const navySlotRevealM = 0.5;
const boxSlotHeightM = minReadableOffsetM;
const boxSlotRevealM = trayRimM;
const doorRevealM = navySlotRevealM;
const loggiaRevealM = storeyHeightM;
const flightWidthM = 1.1;
const runPerRise = 1.28;
const maxRiserM = 0.22;
const landingSideM = portRadiusM;
const railHeightM = 0.95;
const railInsetM = studioRevealM / 10;
const railEndGapM = mullionM * 2;
const railPostPitchM = trayRimM;
const handrailRadiusM = 0.03;
const railPostRadiusM = 0.016;
const entranceLiftM = 1.2;
const narrowScale = 0.8;
const wideScale = 1.4;
```

### Class 3 · Derived Measures (Formeln)

The following formulas run in order after the facts and constants, using `variant` as input. `P`, `N`, `M` and `Y` identify the rose studio, navy slab, mint wing and mustard roof box. `roof` is the actual tray floor and `crest` is the actual parapet top.

```js
const s = variant === 'storeys-minus1' ? -1 : variant === 'storeys-plus1' ? 1 : 0;
const f = variant === 'width-0.8' ? narrowScale : variant === 'width-1.4' ? wideScale : 1;
const bayCount = variant === 'extra-bay' ? 2 : 1;
const lift = variant === 'tall-entrance' ? entranceLiftM : 0;
const n = mainStoreys + s;
const plinthZ = storeyHeightM + lift;
const thresholdZ = fullStoreyM + lift;
const P = n * fullStoreyM + lift;
const N = P + 3 * storeyHeightM;
const M = mainStoreys * fullStoreyM + (1 + s) * storeyHeightM + lift;
const Y = P + fullStoreyM;
const roof = (level) => level - rimHalfM;
const crest = (level) => level + rimHalfM;
const mainRoof = roof(P);
const levelElevationsM = [...new Set([groundZ, plinthZ, thresholdZ, P, N, M, Y])]
  .sort((a, b) => a - b);

const navyWestX = 0;
const towerWidthM = towerWidthInModules * storeyHeightM;
const insertionM = towerWidthM / 2;
const seamX = navyWestX + insertionM;
const navyEastX = navyWestX + towerWidthM;
const mintEastX = seamX + wingWidthM;
const mainFrontY = -fullStoreyM;
const navyFrontY = mainFrontY - westExposureM;
const rearY = fullStoreyM - minReadableOffsetM;
const mainRearY = mainFrontY + mainDepthM;
const nominalStudioWidthM = mainWidthInModules * storeyHeightM;
const bayWidthM = nominalStudioWidthM * f - insertionM;
const mainWestX = navyWestX - bayCount * bayWidthM;

const boxAxisX = navyWestX - bayWidthM / 2 - storeyHeightM / 4;
const boxSideM = fullStoreyM;
const boxFrontY = jambM;
const boxBackY = boxFrontY + boxSideM;
const boxWestX = boxAxisX - boxSideM / 2;
const boxEastX = boxAxisX + boxSideM / 2;
const boxBaseZ = mainRoof - jambM;
const pink = [mainWestX, seamX, mainFrontY, mainRearY, plinthZ, crest(P)];
const navy = [navyWestX, navyEastX, navyFrontY, rearY, plinthZ, crest(N)];
const mint = [seamX, mintEastX, mainFrontY, rearY, groundZ, crest(M)];
const yellow = [boxWestX, boxEastX, boxFrontY, boxBackY, boxBaseZ, crest(Y)];
const footprintAt = ([x0, x1, y0, y1], z0, z1) => [x0, x1, y0, y1, z0, z1];
const plinthPieces = [pink, navy].map((body) => footprintAt(body, groundZ, plinthZ));
const tray = ([x0, x1, y0, y1], level) => [
  x0 + trayRimM, x1 - trayRimM, y0 + trayRimM, y1 - trayRimM, roof(level), crest(level)
];
const pinkTray = tray(pink, P);
const navyTray = tray(navy, N);
const mintTray = tray(mint, M);
const yellowTray = tray(yellow, Y);
const roofBoxSeat = [
  boxAxisX - boxSideM / 4, boxAxisX + boxSideM / 4,
  boxFrontY + boxSideM / 4, boxBackY - boxSideM / 4,
  boxBaseZ - pocketGapM - rimHalfM, boxBaseZ
];

const onFront = (x0, x1, y, depth, z0, z1) => [x0, x1, y, y + depth, z0, z1];
const onWest = (x, depth, y0, y1, z0, z1) => [x, x + depth, y0, y1, z0, z1];
const studioWidthM = (bayWidthM - 2 * jambM) * studioGlazingShare;
const studios = Array.from({ length: bayCount }, (_, i) => {
  const bayLeftX = mainWestX + i * bayWidthM;
  const bayRightX = bayLeftX + bayWidthM;
  const studioAxisX = bayRightX - jambM - studioWidthM / 2;
  return { bayAxisCoord: studioAxisX, bounds: onFront(
    studioAxisX - studioWidthM / 2, studioAxisX + studioWidthM / 2,
    mainFrontY, studioRevealM, plinthZ + studioSillRiseM, P - jambM
  ) };
});
const westAxisY = (navyFrontY + mainFrontY) / 2;
const frontAxisX = seamX;
const portholeZ = Array.from({ length: n }, (_, i) =>
  plinthZ + storeyHeightM + jambM + i * fullStoreyM
);
const ports = portholeZ.map((z) => ({
  west: onWest(navyWestX, portRevealM, westAxisY - portRadiusM, westAxisY + portRadiusM,
    z - portRadiusM, z + portRadiusM),
  front: onFront(frontAxisX - portRadiusM, frontAxisX + portRadiusM,
    navyFrontY, portRevealM, z - portRadiusM, z + portRadiusM)
}));
const lastPortHighZ = portholeZ[n - 1] + portRadiusM;
const navySlotAxisY = rearY - storeyHeightM - jambM;
const navySlot = onWest(navyWestX, navySlotRevealM,
  navySlotAxisY - navySlotWidthM / 2, navySlotAxisY + navySlotWidthM / 2,
  lastPortHighZ, N - jambM
);
const yellowSlot = onFront(boxWestX + jambM, boxEastX - jambM,
  boxFrontY, boxSlotRevealM, Y - storeyHeightM, Y - storeyHeightM + boxSlotHeightM
);

const entryRightX = mintEastX - jambM;
const doorWidthM = storeyHeightM;
const doorAxisX = entryRightX - doorWidthM / 2;
const doorHeadZ = thresholdZ + fullStoreyM;
const door = onFront(entryRightX - doorWidthM, entryRightX, mainFrontY, doorRevealM,
  thresholdZ, doorHeadZ
);
const archRadiusM = doorWidthM / 2;
const archSpringZ = doorHeadZ - archRadiusM;
const loggiaLeftX = entryRightX - doorWidthM - minReadableOffsetM;
const loggiaAxisX = (loggiaLeftX + entryRightX) / 2;
const loggiaHeadZ = M - jambM;
const loggia = onFront(loggiaLeftX, entryRightX, mainFrontY, loggiaRevealM,
  Math.max(doorHeadZ + jambM, loggiaHeadZ - storeyHeightM - jambM), loggiaHeadZ
);

const xLanding = door[0] - landingSideM;
const xEnd = door[1] + landingSideM;
const yFlight = navyFrontY;
const yOuter = yFlight - flightWidthM;
const yFace = mainFrontY;
const rise = thresholdZ - groundZ;
const flightRunM = rise * runPerRise;
const x0 = xLanding - flightRunM;
const count = Math.ceil(rise / maxRiserM);
const treadM = flightRunM / count;
const riserM = rise / count;
const stairStart = [x0, (yOuter + yFlight) / 2, groundZ];
const stairEnd = [doorAxisX, yFace, thresholdZ];
const stairGroundXY = [x0, x0, yOuter, yFlight];
const stairDoorXY = [door[0], door[1], yFace, yFace];
const railY = yOuter + railInsetM;
const railEndX = xEnd - railInsetM;
const railEndY = yFace - railEndGapM;
const railTopZ = thresholdZ + railHeightM;
const railSlopeZ = (x) =>
  groundZ + riserM + railHeightM + (x - x0) * (rise - riserM) / flightRunM;
```

**Assembly and tagging.** Use the two `plinthPieces` as the solid plinth and tag its union envelope. Cut those pieces out of the mint volume through `plinthZ`. Use the planned navy envelope as the guest both times: insert through rose +X at `seamX` and mint −X at `seamX`, both with `depthM = insertionM` and zero clearance. The guest is already at its intended position and both hosts lose the overlap. Carve the trays open upward, then insert the box through rose +Z at `mainRoof` with `depthM = jambM` and `clearanceM = pocketGapM`. Union the seat back into the rose solid. Tag the five envelope bodies and include their occupied pieces after carving. Assign the rose and navy parent to the plinth with `rests-on` and the roof box parent to the rose studio with `inserted-in`.

**Opening and detail geometry.** Use each rectangular bound for its cut and tag. Use circles of radius `portRadiusM` in the porthole rectangles, with steel collars around charcoal centers. Use one repetition group per navy face. The west tags use `westAxisY` or `navySlotAxisY`. The front tags use `frontAxisX`, `boxAxisX`, `doorAxisX`, `loggiaAxisX` or the studio bay's own coordinate. The door cut is vertical up to `archSpringZ` and semicircular above it, centered on `doorAxisX`. Its tag is the bounding box and `thresholdZ` is at the sill. The glazing recess has white bars at the boundaries and the equal subdivisions from `studioGridColumns` and `studioGridRows`, with thickness `mullionM` and glass at half reveal depth. For paired studio glazing in the two-bay variant, assign one studio repetition group. Use charcoal reveals or back plates where the recesses face the light. Keep shadow liners on the pocket walls without burying the box seat.

**Roof and connector tags.** Tag `plinthZ` as a roof, then tag the actual `roof(level)` and `crest(level)` on each of the four assemblies as roof and parapet respectively. Tag `thresholdZ` as both landing and threshold. L1 examines every supplied datum, measuring its distance to the nearest multiple of `storeyHeightM` or, for the tall entrance, to the nearest member of `levelElevationsM`. The floor and crest straddle one exact assembly level by 0.045 m each. This yields 0.09 m tray relief in place of the deeper baseline parapets. Use the actual elevations for the tags.

Build a solid wedge with a common ground plane. For tread index `i` starting at zero, the tread spans from `x0 + i * treadM` to `x0 + (i + 1) * treadM` at `groundZ + (i + 1) * riserM` between `yOuter` and `yFlight`. The landing occupies `[xLanding, xEnd] × [yOuter, yFace]` from ground to `thresholdZ`. Run the steel handrail at `railY` from the first tread center at `railSlopeZ(x0 + treadM / 2)` to `[xLanding, railY, railTopZ]`, then to `[railEndX, railY, railTopZ]` and `[railEndX, railEndY, railTopZ]`. Add posts from each tread center to the rail. On each horizontal rail leg place posts at positive multiples of `railPostPitchM` from the start of the leg up to one `toleranceM` short of its end. Use `handrailRadiusM` and `railPostRadiusM` for their sections. Tag a stair connector from `stairStart` to `stairEnd`. The targets are ground with `stairGroundXY`, and door with the mint host ID, `thresholdZ` and `stairDoorXY`. The endpoint at the threshold is the end of the landing centerline, after the turn from the flight.

## Section 4 · Parametric Variant Rules (no rework)

Re-evaluate the derivation from its inputs for each variant. Keep the lower porthole row registered to the plinth, and keep the doorway program independent of the studio's storey count.

| Variant | Exact change |
| --- | --- |
| `storeys-minus1` | Set `s = −1`. The rose, navy and roof box move down one full storey at the top, and each porthole rank loses its top row. Lower the mint roof by one split level and use the loggia's calculated sill to keep it clear of the arch. |
| `storeys-plus1` | Set `s = +1`. Raise the rose, navy and roof-box tops by a full storey. Add a row at the top of each navy rank and raise the mint roof by one split level. |
| `width-0.8` | Use `f = narrowScale`. Recompute the rose west edge, plinth, tray, glazing and roof-box axis. Fix the rose east seam and navy and mint plan geometry. |
| `width-1.4` | Use `f = wideScale` with the same anchoring and dependencies. |
| `extra-bay` | Set `bayCount = 2`. Extend the rose studio, plinth and tray west by one `bayWidthM`. Repeat the glazing at the same pitch and level. Retain the single roof box over the east bay. |
| `tall-entrance` | Set `lift = entranceLiftM`. Shift both load-bearing plinth decks and the superstructure schedule as derived, raise the threshold and recalculate flight length and count. The mint volume, entire plinth and stair wedge still start at `groundZ`. Supply the explicit `levelElevationsM`. |
| `mirrored` | After derivation transform `(x,y,z)` to `(−x,y,z)` and each X interval `[a,b]` to `[−b,−a]`. Swap −X and +X faces, negate X-axis tags, reflect connector endpoints and XY targets, and reverse triangle winding. The stair rises toward −X in the result. |
| `seed-2` | Set seed to 2 with no dimensional effect. All geometry, tags, colors and repetition orders are deterministic. |

### Formula check

The base and all eight variants return zero L1–L7 misfits. The smallest measured opening clearance is 0.625 m in each case.

| Opening | Limiting separation in metres across the listed variants |
| --- | --- |
| Each studio window | 0.625 to the navy or the right of its bay, at least 0.75 below the sill to plinth and 0.670 above the head. |
| Each west porthole | 0.625 both to the navy front edge and to the rose front where the rose projects across the opening plane. |
| Each front porthole | 1.000 laterally to either slab edge, at least 1.625 vertically to the plinth. |
| Navy upper slot | 0.670 at its head and 0.830 from its sill to the top of the rose body. |
| Roof-box slit | 0.625 to each side edge, 0.795 to the top and at least 1.205 in Z from the rose crest. |
| Arched door | 0.625 to mint east, 1.125 to navy east and at least 2.545 over its head. The landing meets its sill. |
| Upper loggia | 0.625 to mint east and to navy east, 0.670 to the crest. Its lowest sill is 0.625 above the door head. |

For L3 each center is the declared axis by construction. For L4 the portholes share their Z schedule across faces and repeat at `fullStoreyM` within each face. Studio bays repeat on one horizontal schedule with equal head and sill elevations. For L5, compare all parallel bounds of body pairs whose envelope intervals overlap or are within `minReadableOffsetM` in every axis. Compare both tangent bounds of openings with the same face and normal plane, even across hosts. The shared planes coincide, and the smallest positive compared spacing is `minReadableOffsetM`. For L6 the slab and studio each have their full base footprint on the two-piece plinth, the mint retains ground area east of the slab, and the box seat overlaps the main body below the pocket. The physical stair wedge bears on ground. For L7 the landing centerline lies on the door face, inside the door width and exactly at `thresholdZ`; the foot lies on the ground target line.

## Section 5 · Unexplained Measures in the Baseline Copy

Absolute coordinates below describe the baseline copy's origin. H2 re-anchors the new plan at navy west. Margins and offsets can be compared directly.

| Baseline measure or near-miss | Explanation and snap |
| --- | --- |
| Concrete height 1.3 | H1 uses one split level, 1.25 in the base, and the studio and slab share that bearing plane (H4). |
| Rose roof and crest 8.05 and 8.5; navy 11 and 11.4; mint 8.65 and 9; mustard 9.75 and 10.05 | H1 and H14 use assembly levels of 7.5, 11.25, 8.75 and 10 with symmetric roof relief. The old mustard crest was the sole datum within tolerance on the baseline grid. |
| Landing and sill 2.8 | H1 and H12 use one full storey, 2.5, for both. |
| Rose east to mint west gap 0.2; rose to mint front offset 0.3; navy to mint rear offset 0.2 | H2 makes each pair coincident. The different navy front plane comes from the exposed west-strip requirement. |
| Independent studio width and depth 7.2 each; fixed concrete footprint even after width changes | The base frontage is six split-level modules, with 7.25 depth retained as a plan fact. H2 and H4 derive the foundation pieces from the moving footprints. |
| Slab width 2.2, depth 5.5 and front projection 1; mint width 4.2 and depth 4 | H2 and H3 derive the slab width and overlap from split levels and retain the mint frontage as a house fact. The fixed shared rear and the opening clearance at the front determine both depths. |
| Sequential slab insertions of 1.2 and 0.8 moved the guest between hosts | H3 uses one agreed guest envelope with equal host overlap `insertionM` on both sides. |
| Roof box plan spans 2.5 and 2.4, raw height 2.6, embedment 0.6 and pocket gap 0.22 | H5 sets a square of side `fullStoreyM` over the east studio bay. Embedment comes from `jambM`, overall height from the parent and guest levels, and the shared clearance produces the shadow joint. |
| Tray rims of 0.35 on rose, 0.30 on navy, 0.30 on three mint sides and 1.10 on its west side, 0.24 on mustard | H3 and H14 carve a common 0.30 inset after resolving the slab overlap, so the mint west tray rim is interrupted where the projecting slab occupies it. |
| Studio glazing width 3.4, from z = 2 to 6.7, with 0.40 to the projecting slab | H6–H8 use the clear studio bay, a raised sill and a head below the roof plane. The projecting-slab pier becomes 0.625. This resolves one L2 failure. |
| Each of three west portholes had 0.22 to the host front and 0.22 to the rose projection; radius 0.28 and centers at z = 3.1, 5.6, 8.1 | H6, H7 and H9 center the holes in a wider strip and use the shared radius and row schedule. Both clearances become 0.625 for all three openings. This resolves six L2 failures. |
| Three front portholes had lateral center 2.1 and the same raw radius and heights; clearance already passed | H6 and H9 center the rank on the slab axis and share the west rank's row levels. |
| Navy west slot sill 8.05 touched the rose projection. It also missed the upper west porthole's low and high bounds by 0.23 and 0.33 | H7 and H10 put the sill at the last porthole crown and the head below the navy crest. This resolves one L2 and two L5 failures. |
| Mustard slot width 2 and height 0.4, with 0.25 to each jamb | H7 and H10 center the slit in the roof box with two 0.625 jambs and set the opening height from the readable offset. This resolves two L2 failures. |
| Door width 1.2, height 2.7 and 0.40 to mint east; loggia width 1.8, height 2 and 0.50 to mint east; their right edges missed by 0.10 | H7 and H11 share one east jamb at a 0.625 pier. The door width is one split level and its height one full storey. The loggia is one readable offset wider, with its head and sill governed by the roof and door levels. This resolves two L2 and one L5 failures. |
| All eleven opening centers used implicit whole-face centering | H6 and H8–H11 declare the local horizontal bay axes and independently derive each row or opening height. This resolves all eleven L3 failures. |
| Reveal depths of 0.6 for studio, 0.5 for navy slot, 0.3 for mustard slit, 0.5 for the door and 1.3 for the loggia | The constants retain the depth hierarchy from slit to deep loggia. The loggia depth is one split level and its arch counterpart shares the navy slot reveal depth. |
| Stair width 1.1, run 3.2, step count 12, landing width 1.8 and depth 2.4; door and landing centers were 0.2 apart in X | H12 retains the width and base run and step count. The landing width comes from the door plus two side allowances, its depth from the two joined front planes and flight width, and its endpoint lands at the door center. |
| Storey changes left the old cuts and row count in place; the wider plinth variant used the old footprint, the additional bay was unsupported and the raised mint wing lost ground contact | H2, H4, H8, H9 and H11 derive the support footprints, glazing, porthole count and upper openings anew. The tall entrance uses a separate upper datum schedule while the mint wing stays grounded. |

Principles unchanged.
