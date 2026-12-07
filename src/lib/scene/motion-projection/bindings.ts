import {
	dotProduct,
	displacement,
	interpolation,
	unitVector,
	type Vec3
} from '../../core/geometry';
import type { FlowTrack, Score, ScoreObservation, Track } from '../../domain/motion-score';
import type { Drawable } from '../surface';
import { readFlowSegmentId } from './flow-drawables';

type Token = `--${string}`;
type Span = readonly [from: number, to: number];
type Aim = Readonly<{
	/** Id of a track in the score. */
	track: string;
	/** A drawable id, or the stem of every id below it (`target/…`). */
	target: string;
}>;

/**
 * One connection from a track to a property the stage changes without rebuilding geometry.
 * A value of 0 leaves the drawable at rest and 1 applies the full effect.
 *
 * - `fill` scales height about `pivotM`, the Z of the base, across `span` (default 0 to 1); a
 *   scale of 0 or less hides the part.
 * - `lift` translates along Z by the value times `distanceM`.
 * - `glow` mixes the color toward `token` by the value times `amount` (default 1).
 * - `fade` sets fill opacity across `span` (default 0 to 1).
 * - `warp` scales the warp the drawable carries by the value times `amount` (default 1).
 * - `reveal` moves a section plane from `from` to `to` and shows what lies behind it; at 1 the
 *   part is whole.
 * - `flow` lights the segments of a flow track toward `token`. `swell` adds that share of height
 *   to a level segment at full intensity. `rest: 'hidden'` hides dark segments, for pulses laid
 *   over an existing conduit.
 */
export type MotionBinding =
	| (Aim & Readonly<{ channel: 'fill'; pivotM: number; span?: Span }>)
	| (Aim & Readonly<{ channel: 'lift'; distanceM: number }>)
	| (Aim & Readonly<{ channel: 'glow'; token: Token; amount?: number }>)
	| (Aim & Readonly<{ channel: 'fade'; span?: Span }>)
	| (Aim & Readonly<{ channel: 'warp'; amount?: number }>)
	| (Aim & Readonly<{ channel: 'reveal'; from: Vec3; to: Vec3 }>)
	| Readonly<{
			channel: 'flow';
			track: string;
			token: Token;
			amount?: number;
			swell?: number;
			rest?: 'shown' | 'hidden';
	  }>;

/** A compiled set of bindings over one fixed list of drawables. */
export type MotionPlan = Readonly<{
	/** Count of drawables that at least one binding moves. */
	boundCount: number;
	/** Applies an observation and returns the drawables in their original order, sharing every
	 * shape. A drawable whose values did not change keeps its previous reference, and an
	 * observation that changes nothing returns the previous list. */
	project(observation: ScoreObservation): readonly Drawable[];
}>;

type Read = (observation: ScoreObservation) => number;
type Apply = (drawable: Drawable, value: number) => Drawable;
type Motion = Readonly<{ read: Read; apply: Apply }>;

const unit = (value: number) => Math.min(1, Math.max(0, value));
const wholeSpan: Span = /* Exact arithmetic: rest at zero, full effect at one. */ [0, 1];

function across([from, to]: Span, value: number) {
	return from + (to - from) * value;
}

function vertical(drawable: Drawable) {
	return { scale: drawable.vertical?.scale ?? 1, pivot: drawable.vertical?.pivot ?? 0 };
}

function fill(pivot: number, span: Span): Apply {
	return (drawable, value) => {
		const scale = across(span, value);
		if (scale <= 0) return { ...drawable, visible: false };
		return { ...drawable, vertical: { scale, pivot, offset: drawable.vertical?.offset } };
	};
}

function lift(distanceM: number): Apply {
	return (drawable, value) => ({
		...drawable,
		vertical: {
			...vertical(drawable),
			offset: (drawable.vertical?.offset ?? 0) + value * distanceM
		}
	});
}

function glow(token: Token, amount: number): Apply {
	return (drawable, value) => {
		const mixed = unit(value * amount);
		return mixed > 0 ? { ...drawable, colorMix: { token, amount: mixed } } : drawable;
	};
}

function fade(span: Span): Apply {
	return (drawable, value) => ({ ...drawable, fillAlpha: unit(across(span, value)) });
}

function warp(amount: number): Apply {
	return (drawable, value) =>
		drawable.warp ? { ...drawable, warp: { ...drawable.warp, amount: value * amount } } : drawable;
}

function reveal(from: Vec3, to: Vec3): Apply {
	const normal = unitVector(displacement(from, to));
	return (drawable, value) => {
		if (value >= 1) return drawable;
		const front = interpolation(from, to, unit(value));
		return { ...drawable, section: { normal, constant: -dotProduct(normal, front) } };
	};
}

function pulse(binding: FlowBinding, pivot?: number): Apply {
	const light = glow(binding.token, binding.amount ?? 1);
	const swell = binding.swell ?? 0;
	return (drawable, value) => {
		if (value <= 0) return binding.rest === 'hidden' ? { ...drawable, visible: false } : drawable;
		const lit = light(drawable, value);
		if (pivot === undefined || swell === 0) return lit;
		return { ...lit, vertical: { scale: 1 + swell * value, pivot } };
	};
}

function applyTo(binding: CycleBinding): Apply {
	switch (binding.channel) {
		case 'fill':
			return fill(binding.pivotM, binding.span ?? wholeSpan);
		case 'lift':
			return lift(binding.distanceM);
		case 'glow':
			return glow(binding.token, binding.amount ?? 1);
		case 'fade':
			return fade(binding.span ?? wholeSpan);
		case 'warp':
			return warp(binding.amount ?? 1);
		case 'reveal':
			return reveal(binding.from, binding.to);
	}
}

function requireTrack<Kind extends Track['kind']>(score: Score, id: string, kind: Kind) {
	const track = score.tracks.find((candidate) => candidate.id === id);
	if (!track) throw new RangeError(`unknown-track: ${id}`);
	if (track.kind !== kind) throw new RangeError(`track-kind-mismatch: ${id}`);
	// The comparison above established the kind; the generic parameter cannot narrow a union.
	return track as Extract<Track, { kind: Kind }>;
}

type Slot = { index: number; motions: Motion[]; values: number[]; shown?: Drawable };
type Bind = (index: number, motion: Motion) => void;
type FlowBinding = Extract<MotionBinding, { channel: 'flow' }>;
type CycleBinding = Exclude<MotionBinding, FlowBinding>;

function bindFlow(
	binding: FlowBinding,
	track: FlowTrack,
	drawables: readonly Drawable[],
	bind: Bind
) {
	const indexOf = new Map(drawables.map(({ id }, index) => [id, index]));
	for (const { index, from, to } of track.run.segments) {
		const at = indexOf.get(readFlowSegmentId(track.run.id, index));
		if (at === undefined) throw new RangeError(`unbound-target: ${track.run.id}`);
		// Only a level segment swells: scaling a riser along Z would stretch it into its neighbors.
		const apply = pulse(binding, from[2] === to[2] ? from[2] : undefined);
		bind(at, { read: ({ flows }) => flows[track.id].intensities[index], apply });
	}
}

function bindCycle(binding: CycleBinding, id: string, drawables: readonly Drawable[], bind: Bind) {
	const stem = `${binding.target}/`;
	const apply = applyTo(binding);
	let bound = 0;
	for (const [index, drawable] of drawables.entries()) {
		if (drawable.id !== binding.target && !drawable.id.startsWith(stem)) continue;
		if (binding.channel === 'warp' && !drawable.warp)
			throw new RangeError(`missing-warp: ${drawable.id}`);
		bind(index, { read: ({ values }) => values[id], apply });
		bound++;
	}
	if (bound === 0) throw new RangeError(`unbound-target: ${binding.target}`);
}

function createSlots(
	score: Score,
	drawables: readonly Drawable[],
	bindings: readonly MotionBinding[]
) {
	const slots = new Map<number, Slot>();
	const bind: Bind = (index, motion) => {
		const slot = slots.get(index) ?? { index, motions: [], values: [] };
		slot.motions.push(motion);
		slots.set(index, slot);
	};
	for (const binding of bindings) {
		if (binding.channel === 'flow')
			bindFlow(binding, requireTrack(score, binding.track, 'flow'), drawables, bind);
		else bindCycle(binding, requireTrack(score, binding.track, 'cycle').id, drawables, bind);
	}
	return [...slots.values()];
}

function resolveSlot(slot: Slot, base: Drawable, observation: ScoreObservation) {
	let moved = slot.shown === undefined;
	for (const [index, { read }] of slot.motions.entries()) {
		const value = read(observation);
		if (value === slot.values[index]) continue;
		slot.values[index] = value;
		moved = true;
	}
	if (moved)
		slot.shown = slot.motions.reduce(
			(drawable, { apply }, index) => apply(drawable, slot.values[index]),
			base
		);
	return slot.shown ?? base;
}

/**
 * Compiles bindings against a score and a fixed list of drawables. Bindings on one drawable apply
 * in the given order. Throws RangeError when a binding names no track (`unknown-track`), a track
 * of the wrong kind (`track-kind-mismatch`), no drawable (`unbound-target`) or a `warp` target
 * without a warp (`missing-warp`). The plan keeps the last applied values to retain references;
 * the score, drawables and bindings stay untouched.
 */
export function planMotion(
	score: Score,
	drawables: readonly Drawable[],
	bindings: readonly MotionBinding[]
): MotionPlan {
	const slots = createSlots(score, drawables, bindings);
	let shown = drawables;
	return Object.freeze({
		boundCount: slots.length,
		project(observation: ScoreObservation) {
			let changed: Drawable[] | undefined;
			for (const slot of slots) {
				const drawable = resolveSlot(slot, drawables[slot.index], observation);
				if (drawable !== shown[slot.index]) (changed ??= shown.slice())[slot.index] = drawable;
			}
			if (changed) shown = changed;
			return shown;
		}
	});
}
