# Stage contract

One stage owns one canvas, its WebGPU device, renderer, orthographic camera,
scheduled frame, and observer for theme and scheme changes. Coordinates are in meters with Z up.
The canvas is supplied by the caller, who also forwards its CSS pixel size.

`show(drawables, presentation?)` replaces the drawables in order, with one build per drawable
when the ordered shapes change. The optional presentation reads the fitted viewport and
returns drawables with the same IDs and geometry in the same order.

`setDisplay(display: Display)` accepts `normal` (Model), `drawing` and `transparency`. Drawing
uses the stage's pencil shading with the submitted surfaces. An unknown display throws
`RangeError`.

`setPartTransform(id, matrix)` replaces the displayed transform of the matching part until the
next `show`. Pass 16 column-major coefficients with a finite, nonzero Z scale and finite Z
translation in meters. XY defaults to identity. Batched and instanced fills support an affine
XY transform marked `planar: true` with a finite, positive XY determinant. Standalone fills,
including terrain and warped fills, ignore planar transforms and keep their previous pose and
bounds. An invalid matrix throws `RangeError`. An unknown ID has no effect. Supported transforms
update the display without rebuilding geometry, and terrain picking follows the vertical pose.

Ground marks use the footprint of parts touching the lowest plane. The cast shadow projects the bounding outline.
The optional landscape profile fits kilometer-scale geometry and draws only boundaries.
The terrain finish uses a bicubic field of true heights and grades when supplied, contouring every 2 m with a stronger index line every 10 m. The view fit uses visible bounds and accepts an optional focus box, bearing, elevation, fill and zoom. A view narrower than `stageMinimumFitAspect` is fitted as if it had that proportion, so a portrait screen fills its height and crops the sides. An optional elevation curve reads the fitted width in meters. Explicit strokes can set their own token, pixel width and opacity.
The stage counts a new list of shapes as one geometry batch and also counts its individual drawables.
Changing view, display, surface, size or theme preserves those geometries.
Retained parts stay in the scene during `show`; only stale parts leave and new parts join.
`setWork` runs a caller's budgeted task at the start of each frame while it returns true; a
frame that only ran work and changed nothing keeps the last image.
During a camera move, the stage keeps the next frame queued so consecutive updates can use consecutive browser refreshes. If no update arrives, the queued callback keeps the last image and stops.
`read` returns detached state. `delete` releases the stage and may be repeated.
The renderer adapter disables the WebGL fallback, keeps the three.js r187 node frame tick synchronous, and stops it after each submission.
If three.js drops those hooks, the stage continues to submit frames on demand and disposes the renderer and WebGPU device on teardown.

The fixed house is available through `stageExample()`. See `/blocks` for its controls.

A fit can specify the frame width and an offset along the image axes in meters. The stage
reports the fitted width, meters per CSS pixel and the point the camera looks at. A presentation can vary color, opacity,
stroke width and vertical scale from that reading while retaining every drawable's geometry.
The stage view binds pointer and keyboard navigation to those framing inputs.
A wheel or pinch zoom keeps the displayed terrain point under the cursor at the same pixel, even
when the camera elevation follows the frame width; off the terrain it falls back to the plane
through the frame centre. A drawable may set its own face values (roof, lit wall, wall in shade).

A translucent drawable that occludes lays its depth after every opaque body: bodies behind it
show through its tint, only its front layer is tinted, and explicit strokes behind it switch to
their hidden pass, thinner and at the stroke's `hidden` share of its opacity. Strokes lose up to
their `recede` share with view depth. `hatch` adds pencil strokes on faces turned from the sun.
The strokes follow authored mesh positions and normals, with a fixed metric pitch across each
flat-shaded face. Zoom crossfades between pitches, and orbit keeps their phase on the surface.
The shadow finish darkens the ground with the darker of shade and ground, so shadows never stack.
A warp keeps base positions, offsets and normal coefficients in fixed attributes. An amount
uniform deforms fills and stroke endpoints and updates their normals in the shader. Clipping
bounds follow the amount, and terrain picking evaluates the displayed positions on demand.
Amount changes build no geometry and upload no vertex attributes.

`vertical.offset` translates a part along Z in meters after scaling about `vertical.pivot`.
Fills, strokes and terrain anchors follow the same transform. Offset changes update stored
rows or individual object transforms and displayed bounds, with no geometry builds, tile
repacks or vertex uploads. The authored bounds still determine the default camera framing
and ground marks.

`section` keeps points where `normal · displayed world position + constant <= 0`. The plane
applies to fills, strokes, and translucent depth passes, including terrain picking. Missing,
zero-normal or non-finite planes leave the part unclipped. Cutting exposes the existing
surfaces without generating caps. Moving the plane updates a row or uniform and retains all
geometry.

A drawable can set a timeline interval with inclusive `time.born` and optional exclusive
`time.died`. Omit `time` to keep it visible at every supported position. `setYear` queues a frame.
The frame uses one float32 uniform for fills, strokes and depth passes, and fits the automatic
ground cast to the active geometry. Use one drawable per interval if a part returns after a gap.
Camera bounds and drawable geometry stay fixed between timeline changes. Ground picking uses
the camera and timeline position from the last rendered frame.
