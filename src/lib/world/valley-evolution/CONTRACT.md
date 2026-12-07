# Valley evolution

The forecast operates on a padded trunk reach in the existing solved catchment. Its
window defaults to the strongest central bend measured over 650 m stations. The
anchor preserves the original Valley course, reaches, lakes and terrain sampler.
Later years replace the selected trunk and reconnect its junctions. Tributary
drainage, catchment membership and the static drainage diagnostics come from the
original solve. Advancing a forecast copies the accepted sweep state and rasterizes only the
new steps. A forecast can be advanced more than once from the same year.

The seeded resistance lattice draws once in row order. Terrace resistance samples
the static solve before integration. Occupied or previously swept cells use the
lattice's erodibility without the original terrace resistance. The migration
uses the bankfull width. The sweep uses the local wet widths read by the terrain
sampler and references the solved channel elevations. A reach through lake
water is rejected. For moving segments the guard checks the convex envelope
of both endpoint paths. Enclosed dry islands remain passable when this envelope
stays within the dry area.

The year reader returns ground and water in world meters, including oxbow lakes
over cells left by a cutoff. Oxbows fill from the neck inward. Their numeric lake
IDs are assigned after the original lakes and follow the cutoff ordinal.
Point samples along the active river keep their river identity where it overlaps
the edge of an oxbow raster cell.
Their shoreline rings follow exposed cell edges, with water on the left.
The terrain and field readers measure banks against the year's channels and
shorelines. The ground grid applies the terrace thresholds selected at creation and uses
the signed bank distance to identify channel cells. Point bars rise smoothly
with age and blend across neighboring sweep cells. The forecast preserves the
anchor surface while a stationary reach has no cutoff.
The column reader adds alluvium over the erosion surface. It returns four ordered
contacts between the supplied cut base and the local ground surface.
The four static bands have the same heights at the anchor, with zero-thickness
alluvium.

The field reader writes height, along-window slope, across-window slope and signed
bank distance, in row order from the lower left. It returns the minimum sampled
height. The section reader starts at the lower left and walks counterclockwise
without repeating corners. Every column contains the cut base, each contact and
the terrain surface. Both methods fill caller-owned buffers.
