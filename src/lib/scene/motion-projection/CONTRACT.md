# Motion projection contract

Motion is a view of a score reading. The module turns `ScoreObservation` values into properties
the stage changes on retained geometry: vertical scale and offset, color mix, fill opacity, warp
amount, section plane and visibility. It builds geometry once and never per frame.

## Bindings

A binding connects one track to one channel. Cycle bindings address a drawable id or the stem of
every id below it, so `cistern` moves `cistern/water` and `cistern/water/lid`. A value of 0 is
rest and 1 is the full effect.

| Channel  | Track | Property                                                               |
| -------- | ----- | ---------------------------------------------------------------------- |
| `fill`   | cycle | Height scale about `pivotM`; hidden at a scale of 0 or less            |
| `lift`   | cycle | Z translation of value × `distanceM`                                   |
| `glow`   | cycle | Color mix toward a token                                               |
| `fade`   | cycle | Fill opacity                                                           |
| `warp`   | cycle | Amount of the warp the drawable already carries                        |
| `reveal` | cycle | Section plane moving from `from` to `to`; whole at 1                   |
| `flow`   | flow  | Per-segment color mix, optional swell of level segments, optional hide |

`projectFlowRun` builds one drawable per segment with the id `run/segment/index`; a `flow`
binding finds its segments by that id. Callers that draw their own segment geometry use
`readFlowSegmentId` for the same address.

A plan applies bindings on one drawable in the given order and returns drawables in their original
order with their original shapes. A drawable whose values did not change keeps its previous
reference, a resting drawable is the caller's own object, and a reading that changes nothing
returns the previous list. The stage therefore restyles only the parts that moved.

## Player

A player joins a playhead to a clock. It requests no frames itself: while it runs it offers a
`work` object for the stage's frame loop (`StageView`'s `frameWork`), and while it is paused,
hidden or ended it offers none. A new `work` object marks each start, and a superseded one
returns false.

Each run of the work advances the playhead by the elapsed clock time, limited to
`motionMaxFrameDeltaMs`. Frames are due one whole interval of `motionMaxFrameRateHz` apart. A
callback may take a frame up to the slack before it is due, which absorbs display jitter, but the
next due time still advances by the whole interval, so a 75 Hz or 120 Hz display plays at the
capped rate. A late frame restarts the schedule and is not caught up. A callback that arrives
early keeps the loop alive without a reading, so the stage draws nothing for it.

Under `prefers-reduced-motion` the player rests on the score's `stillShare` and does not start by
itself. Scrubbing and an explicit play request still work. If the preference turns on during
unrequested playback, the player returns to the still.

Callbacks run synchronously inside the call that caused them and never during creation; a host
reads the first state with `read()` and `readObservation()`.
