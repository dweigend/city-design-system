# Stage view contract

Mounts one stage on one canvas. The caller supplies drawables, view, display and
a description. The host forwards CSS pixel size and releases the stage on unmount.

See `/blocks` for the fixed house and view controls.

Pass `landscape` when the canvas should frame a terrain plate with boundary strokes. See `/landscape`.

Pass `onCameraReset` to receive the reset while navigation is active and offer it in the
sidebar. See `/landscape`.
The callback receives `undefined` when navigation ends.
