# Playhead contract

A playhead is a time cursor in seconds on a timeline of one positive duration. It holds no clock
and reads no global: the caller supplies every elapsed interval to `advance`, so a run is
reproduced by replaying the same calls.

A looping playhead keeps its time in `[0, durationS)` and counts completed laps. A bounded
playhead keeps its time in `[0, durationS]`, pauses when it reaches the end and reports `ended`;
playing it again restarts at 0. `setTime` scrubs without changing play state or lap count.

The continuation inventory is the snapshot: duration, loop, rate, time, play state and lap count.
A playhead created from a snapshot produces the same states as the uninterrupted run for the
same later calls. `share` and `ended` are derived and ignored on creation.

The playhead decides nothing about what is shown. A reader maps its time to a state.
