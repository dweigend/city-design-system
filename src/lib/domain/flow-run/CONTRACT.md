# Flow run contract

A run is a centerline of at least two points in meters with Z up. Each edge is cut into equal
straight segments nearest the target length, at least one per edge, so a segment never crosses a
vertex. Segment indices count from the first point. Neighboring segments share one endpoint value
and the last segment of an edge ends exactly on its vertex. Zero-length edges are rejected.

A pulse train is an endless row of equal pulses, one per spacing. A pulse has a head, a length and
an intensity profile from head (0) to tail (1), read from an open time curve whose values stay in
`[0, 1]`. A closed curve or one outside that range is rejected when the train is created. The
pulse length is at most the spacing, so pulses never overlap.

A reading takes a phase in spacings. At phase 0 a head leaves the source; phase 1 reads the same
as phase 0. The train extends beyond both ends of the run, so pulses enter and leave without a
jump. A segment takes the profile value at its middle, a point sample that reads smoothly when
the pulse spans at least two segments. Heads are listed in travel order with their arc length
from the run's first point. A backward train uses the last point as its source. `readFlowAt`
reads the same intensity at one arc length without reading the whole run.

Runs, trains and readings carry no time and no color. A score supplies the phase and the scene
assigns the look.
