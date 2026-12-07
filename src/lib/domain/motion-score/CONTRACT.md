# Motion score contract

A score is a timeline of one duration in seconds with tracks in authored order. It is plain frozen
data. `readScore(score, timeS)` is a pure function: the same score and time give the same
observation, in any order of calls, with nothing stored between readings. Playing, pausing and
scrubbing are therefore the same operation as reading, at different times.

A track repeats a whole number of laps per score loop and may shift by a share of its lap. Each
repeat reads the track's curve from 0 again, so an open ramp with two laps rises twice. Because
laps are whole, every track returns to its starting state when a looping score wraps, unless its
author gave a curve different values at 0 and 1. A bounded score ends on the end of the last
repeat: an open curve reaches its last key there instead of starting over.

- A **cycle** track reads one number from a time curve: a fill, a charge, a rhythm.
- A **flow** track moves a pulse train along a run. One head leaves the source per lap, so the
  pulse speed is `laps × spacingM / durationS`, reported as `speedMPerS`. An optional `gain` names
  a cycle track; its value, clamped to `[0, 1]`, scales the intensities. Heads are not scaled.

Cycle tracks are read before flow tracks, so a gain may name a cycle declared anywhere in the
score. A looping score wraps time into `[0, durationS)`. A bounded score clamps time to
`[0, durationS]` and is meant for open curves that play once.

`stillShare` names the moment that stands for the score when it cannot move: under reduced motion
and as a poster frame. A lane samples one track across the loop for the timeline; a flow lane
shows its source-side segment, the first or, for a backward train, the last, which lights as each
head leaves the source.

The `values` and `flows` of an observation are records without a prototype. Every track id is an
own key, including names such as `__proto__` or `constructor`.

The score assigns no color and no geometry. A scene binds track ids to drawables.
