# Stage view contract

Mounts one stage on one canvas. The caller supplies drawables, view, display and
a description. The host forwards CSS pixel size and releases the stage on unmount.

See `/blocks` for the fixed house and view controls.

Pass `landscape` when the canvas should frame a terrain plate with boundary strokes. See `/landscape`.

Pass `cameraControls` to draw a camera reset on the canvas, or `onCameraReset` to receive the
reset while navigation is active and offer it elsewhere, such as in the sidebar of `/landscape`.
The callback receives `undefined` when navigation ends.
