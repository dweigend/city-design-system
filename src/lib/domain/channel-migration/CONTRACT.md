# Channel migration

Input is downstream packed XY in meters. Uniform stations are quantized to signed
integer millimeters and pinned at the ends. Curvature and upstream memory give
the travel in meters for a step. An excessive move rejects with the
unstable-step error before a frame is emitted. A resistance callback returns a
value in [0, 1]. The step and keyframe durations are fixed for a history. The start
and end years must span a positive whole number of steps.

A neck joins nodes at most one bankfull width apart, with at least three widths
of channel between them. The scan takes the earliest upstream node and the
furthest qualifying downstream partner. It resumes after the chosen partner.
The loop closes at the upstream neck and receives the next cutoff ordinal.
Resampling occurs only after a cutoff, so changing the keyframe cadence
preserves the integration, cutoff order and IDs.

Reads interpolate each keyframe interval using paired nodes. At the year of a
cutoff they read the shortened channel. Actual integration frames are also
retained in order for sweep replay. All exposed coordinate buffers are copies.
Continuation resumes from the actual final frame and preserves the integration
settings and event ordinal. Use the context factory when resistance depends on
accepted steps. Each run creates a fresh context and replays its saved frames
before advancing. The context owns the resistance reader when supplied.
The external step callback sees the newly accepted frames on continuation.
