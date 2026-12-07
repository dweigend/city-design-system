# Channel migration

Input is downstream packed XY in meters. Uniform stations are quantized to signed
integer millimeters and pinned at the ends. Curvature and upstream memory give
the travel in meters for a step. An excessive move rejects with the
unstable-step error before a frame is emitted. A resistance callback returns a
value in [0, 1]. The step and keyframe durations are fixed for a history. The start
and end years must span a positive whole number of steps. A decimal year may
round to a whole index within floating-point error and one billionth of a step.

A neck joins nodes at most one bankfull width apart, with at least three widths
of channel between them. The scan takes the earliest upstream node and the
furthest qualifying downstream partner. It resumes after the chosen partner.
The loop closes at the upstream neck and receives the next cutoff ordinal.
Resampling occurs only after a cutoff, so changing the keyframe cadence
preserves the integration, cutoff order and IDs.

The stepper cuts crossed non-neighboring segments at their shared point. Reads
interpolate within one accepted integration step. A potentially crossed sample
uses the preceding simple course until the step can be read safely. The exact
stored cutoff year reads the shortened channel. Reads just outside the history
use the stored boundary year if the request rounds to that step. Keyframe
summaries remain available separately. Coordinate buffers returned to callers
are copies.

Continuation resumes from the actual final frame with the same settings and
event ordinal. When resistance depends on previous steps, the context factory
can supply a copy operation that carries accepted state forward. A context
without a copy operation rebuilds its state using the saved frames. The external
step callback receives the newly accepted frames on continuation.

Appending steps shares the earlier frames and completed keyframes. The current
partial keyframe is assembled when the intervals are read. A continuation with
a copyable context processes just the new frames.
