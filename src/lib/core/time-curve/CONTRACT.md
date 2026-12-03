# Time curve contract

A phase is the share of one lap in `[0, 1)`. A curve assigns a value to every phase from keys in
strictly ascending lap order. Each key names the easing of the span that arrives at it.

A closed curve eases from its last key to its first across the lap seam, so a loop never jumps
unless the author places keys with different values at 0 and 1. An open curve holds its first
value before the first key and its last value after the last key, for a transition that plays once.

Reading is a pure function of the curve and the phase. A key is read exactly at its own position.
The easings `linear`, `smooth`, `in` and `out` are monotonic polynomials evaluated with addition
and multiplication only; no reading calls a transcendental function. `hold` keeps the previous
value until its key. Because every easing is monotonic, the keys bound the curve.

Phases, shares and values are dimensionless. Time and period share one caller-chosen unit.
