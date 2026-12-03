/** Module: Shapes time into wrapped phases, eased shares and keyframed curves. */

/** Polynomial easing of the span that arrives at a key. `hold` keeps the previous value until the key. */
export type Ease = 'linear' | 'smooth' | 'in' | 'out' | 'hold';

/** One key of a curve: a share of the lap in [0, 1], the value there, and the easing of the span
 * arriving at it. The easing defaults to `smooth`. */
export type CurveKey = Readonly<{ at: number; value: number; ease?: Ease }>;

/** A closed curve joins its last key to its first across the lap seam. An open curve holds its
 * first value before the first key and its last value after the last key. Closed by default. */
export type CurveOptions = Readonly<{ closed?: boolean }>;

/** A validated, frozen curve over one lap, with keys in ascending order. */
export type Curve = Readonly<{ keys: readonly Readonly<Required<CurveKey>>[]; closed: boolean }>;

/** The lowest and highest value a curve can take. */
export type CurveRange = Readonly<{ min: number; max: number }>;

const easeNames: ReadonlySet<string> = new Set(['linear', 'smooth', 'in', 'out', 'hold']);

function wrap(turns: number) {
	const phase = turns - Math.floor(turns);
	// Rounding can lift a tiny negative turn to exactly one.
	return phase < 1 ? phase : 0;
}

/**
 * Returns the share of the current lap in [0, 1) for a time and a period in the same unit.
 * `offset` shifts the result by a share of one lap and defaults to 0. Negative times wrap
 * backward. Throws RangeError for a nonfinite time or offset or a period that is not positive.
 */
export function readPhase(time: number, period: number, offset?: number): number {
	if (!Number.isFinite(period) || period <= 0) throw new RangeError('invalid-period');
	const turns = time / period + (offset ?? 0);
	if (!Number.isFinite(turns)) throw new RangeError('non-finite-phase');
	return wrap(turns);
}

/**
 * Eases a share clamped to [0, 1]. Every easing maps 0 to 0, rises monotonically and uses only
 * addition and multiplication. `hold` stays at 0: its span jumps at the arriving key.
 */
export function readEase(ease: Ease, share: number): number {
	const s = Math.min(1, Math.max(0, share));
	switch (ease) {
		case 'linear':
			return s;
		case 'smooth':
			return s * s * /* Exact arithmetic: smoothstep 3s² − 2s³. */ (3 - 2 * s);
		case 'in':
			return s * s;
		case 'out':
			return s * /* Exact arithmetic: 1 − (1 − s)² expands to s(2 − s). */ (2 - s);
		case 'hold':
			return 0;
	}
}

function resolveKey(key: CurveKey, previousAt: number): Readonly<Required<CurveKey>> {
	const { at, value, ease = 'smooth' } = key;
	if (!Number.isFinite(at) || at < 0 || at > 1) throw new RangeError('key-outside-lap');
	if (at <= previousAt) throw new RangeError('unordered-keys');
	if (!Number.isFinite(value)) throw new RangeError('non-finite-value');
	if (!easeNames.has(ease)) throw new RangeError('unknown-ease');
	return Object.freeze({ at, value, ease });
}

/**
 * Validates keys in strictly ascending lap order and returns a detached, frozen curve.
 * Throws TypeError for an empty list and RangeError (`key-outside-lap`, `unordered-keys`,
 * `non-finite-value`, `unknown-ease`) for an invalid key. Leaves the input untouched.
 */
export function defineCurve(keys: readonly CurveKey[], options?: CurveOptions): Curve {
	if (!Array.isArray(keys) || keys.length === 0) throw new TypeError('empty-curve');
	let previousAt = -Infinity;
	const resolved = keys.map((key: CurveKey) => {
		const next = resolveKey(key, previousAt);
		previousAt = next.at;
		return next;
	});
	return Object.freeze({ keys: Object.freeze(resolved), closed: options?.closed ?? true });
}

type Key = Curve['keys'][number];

function blend(from: Key, to: Key, share: number) {
	return from.value + (to.value - from.value) * readEase(to.ease, share);
}

function readInner(keys: Curve['keys'], at: number) {
	let index = 1;
	while (keys[index].at <= at) index++;
	const from = keys[index - 1];
	const to = keys[index];
	return blend(from, to, (at - from.at) / (to.at - from.at));
}

function readSeam(first: Key, last: Key, at: number) {
	const span = first.at + 1 - last.at;
	const travelled = at >= last.at ? at - last.at : at + 1 - last.at;
	return blend(last, first, travelled / span);
}

/**
 * Reads a curve at a phase in laps. A closed curve wraps the phase into [0, 1) and eases from its
 * last key to its first across the seam, so its value at 0 and 1 agree. An open curve clamps the
 * phase to [0, 1]. A key is read exactly at its own position. Throws RangeError for a nonfinite phase.
 */
export function readCurve(curve: Curve, phase: number): number {
	if (!Number.isFinite(phase)) throw new RangeError('non-finite-phase');
	const { keys, closed } = curve;
	const first = keys[0];
	const last = keys[keys.length - 1];
	const at = closed ? wrap(phase) : Math.min(1, Math.max(0, phase));
	if (at >= first.at && at < last.at) return readInner(keys, at);
	if (closed) return readSeam(first, last, at);
	return at < first.at ? first.value : last.value;
}

/** Measures the value range of a curve. Every easing is monotonic, so the keys bound the curve. */
export function measureCurve(curve: Curve): CurveRange {
	const values = curve.keys.map(({ value }) => value);
	return { min: Math.min(...values), max: Math.max(...values) };
}
