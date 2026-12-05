# House B · Transfer from House A

## Transfer summary

New rules required: 5

Reused: H1, H2, H3, H4, H5, H6, H7, H8, H9, H10, H11, H12, H13, H14. H2 and H3 use the rear seam of a single hall, with the tower projecting west of it. H11 supplies the shared jamb and one-sided widening for two rectangular openings. H14 applies to the flat roof trays.

The camera looks from above the front-west corner. +X runs left to right on the front elevation, −Y faces the camera, +Y runs toward the rear, and +Z rises from ground at z = 0. The navy tower sits behind and to the west of a pale concrete hall. Its mint vent rises over paired steel portholes. A mustard stair climbs rearward along the tower's exposed west side. The hall has two large white grids, a dark rectangular garage door and three blue sawtooth roof sections. To its right, a low charcoal and sand terrace sits in front of an ochre pavilion with a glazed band on two sides, a shaded space beneath and a dark diagonal brace. A white ribbed portal frames the rear. A mustard box shows through its open side, and a raking concrete screen encloses the outer court.

Use matte `concrete`, `navy`, `mint`, `mustard`, `charcoal`, `white` and `steel` from House A. Use matte `slateBlue` #527A94 for the sawteeth, `ochrePlaster` #B48454 for the pavilion, `sandPlaster` #CEAD8C for the terrace band and `mutedCopper` #9C7D67 for the pipes. Glazing is dark with subdued reflections. The exact support positions beneath the pavilion and the stair door behind the landing are inferred from the visible structure. The pavilion glazing keeps a solid shared corner pier to satisfy H7.

## House B facts

Lengths in the table are in split-level modules, except where an inherited style dimension is named. Positions and dimensions within a row belong to the same assembly.

| # | House fact | Value |
| --- | --- | --- |
| A | Hall footprint | Six modules across X by five along Y, with its front two modules forward of the origin. Its west face is at X zero. |
| B | Hall heights | One-module concrete base band, eaves at seven modules, ridge at nine. |
| C | Roof sections | Three equal blue sections run along Y. Each rises at its west boundary and falls toward +X. |
| D | Tower footprint | Four modules across, with three exposed west of the hall. It overlaps the hall rear by one module and extends three modules beyond it. |
| E | Tower vertical schedule | One-module plinth, roof assembly at ten modules, three portholes per face at a two-module pitch starting at three modules. |
| F | Tower active faces | Paired ranks on west and front. Upper slot on the front, toward the hall. Stair door near the rear of the west face. |
| G | Roof vent | One mint cylinder centred on the tower tray, with radius `jambM` and height of two modules above the roof assembly. |
| H | Hall west grid | One grid starts a jamb behind the front corner and stops a jamb before the tower overlap. |
| I | Hall front apertures | A garage and upper grid share their east jamb at four modules. A narrow service door occupies the remaining east pier. |
| J | Tower stair | One mustard flight rises toward +Y, then turns toward +X onto the tower door sill at two modules. |
| K | Terrace | Ground-bearing, four modules wide and four deep, one module east of the hall, with walking surface at two modules. |
| L | Pavilion | Starts on the terrace west axis, sits two modules behind the hall front and spans five modules across and four deep. Underside at four modules, roof assembly at seven. |
| M | Pavilion glazing | Same sill and head on the front and west faces at five and six modules. |
| N | Pavilion bearing | Full-width rear support, one module deep. One dark diagonal brace near the front bears on the terrace. |
| O | Rear core and insert | Three modules wide and four deep behind the pavilion, with its roof at six modules and a mustard square insert two modules higher. |
| P | Rear portal | Six transverse white ribs at equal pitch, framing an open front. Upper datum ten modules, beam underside nine. |
| Q | Court screen | Concrete front screen starts at the pavilion east plane and extends four modules east. The crest rises from three to six modules, then returns rearward level. |
| R | Surface accents | White mullions, steel rails and collars, charcoal recesses, copper pipes, and a serrated sand stripe beneath the terrace edge. |

## New rules

| ID | Relation | What House B adds |
| --- | --- | --- |
| N1 | Ridges and eaves `on-level` on their respective grid datums. `repeat` the equal-width sloping sections along X. Each section `rests-on` the hall wall volume. | A repeated sawtooth roof replaces the flat tray on the hall. Each section has a high west edge and a low east edge. |
| N2 | `centred-in` the tower tray and `inserted-in` its floor at `jambM` embedment. The cylinder `rests-on` a concealed circular seat. | H5 supplies the seat and shadow clearance. The circular solid and pocket extend the rectilinear roof-insert profile. |
| N3 | The pavilion `rests-on` a rear bearing and projects forward as a cantilever. The brace `rests-on` the terrace and its upper end is `flush-with` the pavilion underside. | The upper box leaves an open ground space under its forward portion. An inclined structural brace provides a second load path to ground. |
| N4 | `repeat` rigid three-sided ribs at equal pitch. Both legs `rest-on` ground. Their heads are `on-level`, and the beam ends are `flush-with` the leg exteriors. | Repeated solid portal frames create an open canopy and carry their own roof beams. |
| N5 | The screen `rests-on` ground. Both extremes of the raking crest are `on-level`, and its high end is `flush-with` the level crest of the return. | A ground-bearing raking wall turns into a level side wall around the open court. |

## Derived geometry

### Constants and conventions

Use the constants from House A by name. Here `S = storeyHeightM = 1.25 m`, `J = jambM = S/2`, `groundZ = 0`, `openingEdgeMarginM = 0.6 m`, `minReadableOffsetM = 0.5 m` and `toleranceM = 0.05 m`. `fullStoreyM = 2*S`. Other submodule dimensions use the inherited style constants or the named derivations below. Coordinates are in metres, and intervals include their endpoints.

Use `box(x0,x1,y0,y1,z0,z1)` in House A's order. `mid(a,b) = (a+b)/2`. For a tray at datum `h`, use `floor(h) = h − rimHalfM`, `crest(h) = h + rimHalfM` and the H14 cut spanning `[x0 + trayRimM,x1 − trayRimM] × [y0 + trayRimM,y1 − trayRimM] × [floor(h),crest(h)]`. The real floor and crest are roof and parapet tags. Apply the tray cut to the tower, pavilion, rear core and mustard insert. Recesses have charcoal liners. Where tagged envelopes have overlaps or open space, publish their occupied pieces after cuts.

### Hall, tower and roof

```text
F = −2*S
hallEast = 6*S
R = F + 5*S
eave = 7*S
ridge = 9*S
hallWalls = box(0,hallEast,F,R,groundZ,eave)

towerWest = −3*S
towerEast = S
towerFront = R − S
towerRear = R + 3*S
towerLevel = 10*S
towerBase = S
tower = box(towerWest,towerEast,towerFront,towerRear,towerBase,crest(towerLevel))
towerPlinth = box(towerWest,towerEast,towerFront,towerRear,groundZ,towerBase)

toothCount = 3
pitch = hallEast/toothCount
x_i = i*pitch, i = 0 through toothCount − 1
tooth XZ polygon = [(x_i,eave), (x_i,ridge), (x_i+pitch,eave)]
```

Extrude each tooth polygon through `[F,R]` in Y. Union the prisms with the hall walls as one load-bearing body with envelope top `ridge`. The hall wears concrete, lighter at the lower band up to `S`. In the overlap, subtract the tower plinth from the hall below `towerBase`, and use the fixed tower as the H3 guest through the hall's +Y plane at `R` with `insertionM = S` and zero clearance. Resolve the overlap through the teeth as well as the walls. The hall retains ground bearing across the rest of its footprint. Tag eave and ridge as the actual roof datum endpoints of the sloping planes. If rendering the small serrated rake edge, repeat the blue cap blocks across each rake at pitch `pitch/(studioGridColumns*studioGridRows)`, with volume contained within the tooth and accent restricted to one `mullionM` strip behind its front profile.

Cut the tower tray, then let `ventX = mid(towerWest,towerEast)`, `ventY = mid(towerFront,towerRear)`, `ventBase = floor(towerLevel) − J` and `ventTop = towerLevel + 2*S`. Cut a vertical circular pocket of radius `J + pocketGapM` between `ventBase − pocketGapM − rimHalfM` and `floor(towerLevel)`. Union a coaxial seat of radius `J/2` back into the tower from that pocket bottom to `ventBase`. The solid mint cylinder is radius `J` from `ventBase` to `ventTop`, with flat cap tagged at `ventTop`. The seat bears directly on the solid tower below the pocket.

### East and rear volumes

```text
pavWest = hallEast + S
pavEast = pavWest + 5*S
pavFront = F + 2*S
pavBack = pavFront + 4*S
pavBase = 4*S
pavLevel = 7*S
pavilion = box(pavWest,pavEast,pavFront,pavBack,pavBase,crest(pavLevel))
bearing = box(pavWest,pavEast,pavBack−S,pavBack,groundZ,pavBase)

deckFront = F − S
deckRear = deckFront + 4*S
deckEast = pavWest + 4*S
deckLevel = 2*S
terrace = box(pavWest,deckEast,deckFront,deckRear,groundZ,deckLevel)
braceFoot = [pavWest+J,pavFront+J,deckLevel]
braceHead = [pavWest+2*S,pavFront+J,pavBase]

coreRear = pavBack + 4*S
coreLevel = 6*S
core = box(pavWest,pavWest+3*S,pavBack,coreRear,groundZ,crest(coreLevel))
insertLevel = coreLevel + 2*S
insertX = pavWest + 3*S/2
insertFront = pavBack + S
insertBase = floor(coreLevel) − J
mustardInsert = box(insertX−S,insertX+S,insertFront,insertFront+2*S,
                    insertBase,crest(insertLevel))

screenLeft = pavEast
screenRight = screenLeft + 4*S
screenFront = pavFront + S
screenBack = pavBack + S
screenLow = 3*S
screenHigh = 6*S

portalWest = hallEast
portalEast = screenRight + S
portalFront = screenBack
portalLevel = 10*S
beamBottom = 9*S
ribCount = 6
ribDepth = minReadableOffsetM
ribPitch = 2*ribDepth
ribY_i = portalFront + i*ribPitch, i = 0 through ribCount − 1
portalRear = ribY_(ribCount−1) + ribDepth
```

The ochre pavilion bears on the grounded rear pier. Tag its forward projection as a cantilever with its bearing and brace identified. Form the charcoal brace from a straight rectangular bar of section `portRadiusM` by `portRadiusM` along the line from `braceFoot` to `braceHead`. Trim both ends horizontally at their bearing planes. The rear pier takes the rear load and the brace transfers load at the front to the ground-bearing terrace. Use mint and pale concrete on the shaded rear bearing. Keep the forward space under the pavilion open.

Finish the terrace top in concrete. Give its exposed sides a sand stripe from `deckLevel − J` to `deckLevel − mullionM`, with charcoal below and a thin concrete cap above. Repeat a triangular color boundary of amplitude `portRadiusM/2` on the lower stripe edge. Use `studioGridColumns*studioGridRows` equal periods on each exposed side. Paint this boundary within the side plane. Put the steel rail along the front edge, inset `railInsetM` from it and both ends, with the top at `deckLevel + railHeightM`. Apply the post spacing and sections from House A.

Insert the mustard box through the rear core tray as in H5. Cut the box footprint expanded by `pocketGapM` on four sides from `insertBase − pocketGapM − rimHalfM` through the tray floor. Union a concealed seat consisting of the middle half of the box footprint in X and Y from the pocket bottom to `insertBase`. Apply the insert's own roof tray. The core retains ground bearing.

The raking wall fills `[screenLeft,screenRight] × [screenFront,screenFront+J]` from ground to
`screenLow + (screenHigh−screenLow)*min(1,(x−screenLeft)/(screenRight−J−screenLeft))`.
This reaches the high crest one jamb before the outer edge, leaving a level junction. Union it with the return `box(screenRight−J,screenRight,screenFront+J,screenBack,groundZ,screenHigh)`. Tag the low and high ends of the raking crest and the level return crest at their actual heights. Use matte concrete with a charcoal inner face.

For each portal rib, extrude the following three XY footprint pieces through their stated Z intervals, always with Y interval `[ribY_i,ribY_i+ribDepth]`:

- West leg from `portalWest` to `portalWest+S` in X, ground to `beamBottom`.
- East leg from `portalEast−S` to `portalEast` in X, ground to `beamBottom`.
- White crossbeam from `portalWest` to `portalEast` in X, `beamBottom` to `portalLevel` in Z.

Use white on the outer faces, charcoal on the recessed interior faces and the open gaps to produce the banding. A white longitudinal spine of width `J`, centred on `mid(portalWest,portalEast)`, runs from `portalFront` to `portalRear` in Y and `beamBottom` to `portalLevel` in Z. It intersects and ties together the ribs at their crown. Tag the portal assembly envelope with these occupied pieces. The load from each beam and the spine runs into the two grounded legs. The beam tops lie on `portalLevel`. The portal opening is the open span between supports, with no cut through a solid façade.

### Face frames and opening bounds

On a front face at `y = host.ymin`, use `u = x − host.xmin`, `v = z − host.zmin`, inward depth +Y and `axisKind: 'x'`. On a west face at `x = host.xmin`, use `u = y − host.ymin`, `v = z − host.zmin`, inward depth +X and `axisKind: 'y'`. A row in the table gives the two world tangent intervals `[a,b]` and `[z0,z1]`. Every opening's `bayAxisCoord = mid(a,b)` and its vertical center is `mid(z0,z1)`. The box cut extends from the face inward by the stated reveal, with the circular and arched profiles overriding the rectangular cut as described below.

```text
garageLeft = S
sharedJamb = 4*S
garageHead = 2*S
serviceRight = hallEast − J
serviceLeft = serviceRight − S
facadeHead = eave − J
portFrontX = −2*S
portWestY = towerFront + S
portZ_i = 3*S + i*fullStoreyM, i = 0 through 2
portTop = portZ_2 + portRadiusM
slotX = −S
doorY1 = towerRear − J
doorY0 = doorY1 − S
doorAxisY = mid(doorY0,doorY1)
threshold = 2*S
doorHead = threshold + fullStoreyM
doorSpring = doorHead − S/2
```

| Host and face | Feature | `[a,b]` | `[z0,z1]` | Reveal |
| --- | --- | --- | --- | --- |
| Hall, west | Studio grid | `[F+J,towerFront−J]` | `[S+studioSillRiseM,facadeHead]` | `studioRevealM` |
| Hall, front | Studio grid | `[garageLeft−minReadableOffsetM,sharedJamb]` | `[garageHead+J,facadeHead]` | `studioRevealM` |
| Hall, front | Garage | `[garageLeft,sharedJamb]` | `[groundZ,garageHead]` | `doorRevealM` |
| Hall, front | Service door | `[serviceLeft,serviceRight]` | `[groundZ,garageHead]` | `doorRevealM` |
| Tower, front | Portholes | `[portFrontX−portRadiusM,portFrontX+portRadiusM]` | `[portZ_i−portRadiusM,portZ_i+portRadiusM]` | `portRevealM` |
| Tower, west | Portholes | `[portWestY−portRadiusM,portWestY+portRadiusM]` | `[portZ_i−portRadiusM,portZ_i+portRadiusM]` | `portRevealM` |
| Tower, front | Upper slot | `[slotX−navySlotWidthM/2,slotX+navySlotWidthM/2]` | `[portTop,towerLevel−J]` | `navySlotRevealM` |
| Tower, west | Stair door | `[doorY0,doorY1]` | `[threshold,doorHead]` | `doorRevealM` |
| Pavilion, front | Horizontal glazing | `[pavWest+J,pavEast−J]` | `[5*S,6*S]` | `boxSlotRevealM` |
| Pavilion, west | Horizontal glazing | `[pavFront+J,pavBack−J]` | `[5*S,6*S]` | `boxSlotRevealM` |

Use House A's grid construction and bar thickness. On pavilion slits use `studioGridColumns` equal bays and one row with the inherited bar thickness and glazing set at half reveal. Each studio grid has a `J` jamb to its bay end, at `towerFront` on the west and `sharedJamb+J` on the front. The band glazing has the same elevations on both faces and meets visually at the ochre pier. Porthole cuts use the declared circle centres and radius `portRadiusM`, steel collars and charcoal backs. Tag one repetition group per porthole face. The tower slot sill shares both ranks' upper crown. The west stair opening has vertical sides up to `doorSpring` and a semicircle of radius `S/2` above, centred on `doorAxisY`. The garage and service door are flat-headed and dark, with sills at ground. For each of these doors, put a flush approach on the ground over `[a,b] × [F−S,F]`. The walking line runs from `[mid(a,b),F−S,groundZ]` to `[mid(a,b),F,groundZ]`, with the door target at its face and sill. Tag the approach landing and door threshold at `groundZ`. The approach is continuous ground, so no additional stair or structural connector is needed.

Use two thin copper service pipes on solid hall piers. The west pipe is centred at `y = towerFront−railInsetM` and runs at `x = −railInsetM` from `S` to `eave−J`. The front pipe is centred at `x = serviceLeft−railInsetM`, at `y = F−railInsetM`, from `garageHead+J` to `eave−J`. Extend its bottom toward +X by `railEndGapM`. At each top, turn inward to the hall face. Sweep the polyline with `handrailRadiusM`. These surface details leave the cuts clear.

### Stair and landing

```text
landY0 = doorY0 − J
landY1 = doorY1 + J
flightInnerX = towerWest − minReadableOffsetM
flightOuterX = flightInnerX − flightWidthM
rise = threshold − groundZ
run = rise*runPerRise
footY = landY0 − run
count = ceil(rise/maxRiserM)
tread = run/count
riser = rise/count
stairStart = [mid(flightOuterX,flightInnerX),footY,groundZ]
stairEnd = [towerWest,doorAxisY,threshold]
groundTarget = [flightOuterX,flightInnerX,footY,footY]
doorTarget = [towerWest,towerWest,doorY0,doorY1]
```

For each tread index `i = 0 through count−1`, build a grounded block on `[flightOuterX,flightInnerX] × [footY+i*tread,footY+(i+1)*tread]` to `groundZ+(i+1)*riser`. The landing fills `[flightOuterX,towerWest] × [landY0,landY1]` from ground to `threshold`. The walking line reaches the landing along +Y, follows its centre toward `doorAxisY`, then turns +X onto `stairEnd`. The whole connector is mustard. Put the outer rail at `x = flightOuterX+railInsetM`, from the first tread centre up to `landY0`, then to `landY1−railInsetM`. Turn the last leg toward +X and finish at `towerWest−railEndGapM`. Use the H12 slope with `y−footY` in place of its X run, finishing at `threshold+railHeightM`. Add posts at each tread centre and at the inherited post pitch on the horizontal legs, stopping one `toleranceM` before each end. Tag one stair connector with the endpoints above. Use the ground target and the tower door target with its host ID and sill level.

### Formula checks

| Check | Result from the geometry |
| --- | --- |
| L1 | Ground, plinth top, eaves, ridges, vent cap, deck, portal crown, screen crest endpoints, all thresholds and the landing are integer multiples of `S`. The actual tray floors and parapet crests differ from their grid datum by `rimHalfM = 0.045 m < toleranceM`. For the raking and sloping profiles, the datum tags are the two physical extremal edges. |
| L2 | The smallest host clearance is `J = 0.625 m`. The west hall grid stops `J` before the tower and its plinth on the opening plane. The front tower slot clears the hall by `S−navySlotWidthM/2 = 0.875 m`. The other tower front opening bounds are farther west. The pavilion west slit clears the rear core by `J` and the rear bearing vertically by `S`. The terrace and brace lie below the pavilion slits. The tower landing meets the stair door sill and clears the west portholes in Y. The ground-level doors use the H7 sill exception at the ground approach. |
| L3 | Every horizontal and vertical centre is derived from its opening bounds. The circular ranks have explicit local frame, axis and row values. |
| L4 | Each porthole rank repeats vertically at `fullStoreyM` and both ranks use the same height schedule. Portal ribs and roof sections repeat at their own uniform pitches. |
| L5 | Among body envelopes and coplanar opening bounds compared under H13, shared planes coincide within `toleranceM`. The upper front hall grid's west edge is exactly `minReadableOffsetM` from the garage west jamb. All other distinct compared planes are separated by at least that amount. Tray relief, liners and rails are assembly details. |
| L6 | Hall, tower plinth, terrace, pavilion bearing, core, screen and portal legs meet ground. Tower and teeth bear on the plinth and hall respectively. Both roof inserts sit on restored, solid-backed seats. The pavilion bears at the rear and its brace transfers load into the terrace. The exterior stair and landing bear on ground. |
| L7 | The stair foot is on the declared ground interval at `groundZ`. The landing and door have exactly the same sill elevation and meet at the centre of the declared door target. |

The formula audit gives zero hard and zero soft misfits, with a minimum opening clearance of 0.625 m and a maximum roof datum deviation of 0.045 m. Principles unchanged.
