/** Module: Composes cycle and flow tracks into one score that is read at any time. */
import { readCurve, readPhase, type Curve } from '../../core/time-curve';
import {
	readFlow,
	readFlowAt,
	type FlowObservation,
	type FlowRun,
	type PulseTrain
} from '../flow-run';

type TrackTiming = Readonly<{
	/** Stable address of the track inside its score. */
	id: string;
	/** Reader-facing name. Defaults to the id. */
	label?: string;
	/** Whole repeats per score loop, at least 1. Defaults to 1. */
	laps?: number;
	/** Shift as a share of one lap. Defaults to 0. */
	offset?: number;
}>;

/** One number over time, read from a curve: a fill, a charge, a rhythm. */
export type CycleTrackSpec = TrackTiming & Readonly<{ kind: 'cycle'; curve: Curve }>;

/** Pulses along a run. One head leaves the source per lap. `gain` names a cycle track whose
 * value, clamped to [0, 1], scales the intensities. */
export type FlowTrackSpec = TrackTiming &
	Readonly<{ kind: 'flow'; run: FlowRun; train: PulseTrain; gain?: string }>;

/** A timeline of one duration and its tracks. A looping score repeats; a bounded score plays
 * once. `stillShare` is the share of the duration that stands for the score when it cannot move. */
export type ScoreSpec = Readonly<{
	durationS: number;
	loop?: boolean;
	stillShare?: number;
	tracks: readonly (CycleTrackSpec | FlowTrackSpec)[];
}>;

/** A resolved cycle track. */
export type CycleTrack = Readonly<Required<CycleTrackSpec>>;
/** A resolved flow track with its derived pulse speed in meters per second. */
export type FlowTrack = Readonly<
	Required<Omit<FlowTrackSpec, 'gain'>> & { gain: string | undefined; speedMPerS: number }
>;
/** A resolved track of either kind. */
export type Track = CycleTrack | FlowTrack;

/** A validated, frozen score with its tracks in authored order. */
export type Score = Readonly<{
	durationS: number;
	loop: boolean;
	stillShare: number;
	tracks: readonly Track[];
}>;

/** The state of every track at one time. `timeS` and `share` are placed inside the score. */
export type ScoreObservation = Readonly<{
	timeS: number;
	share: number;
	values: Readonly<Record<string, number>>;
	flows: Readonly<Record<string, FlowObservation>>;
}>;

function readTiming({ id, label, laps, offset }: TrackTiming, ids: Set<string>) {
	if (typeof id !== 'string' || id.length === 0) throw new TypeError('missing-track-id');
	if (ids.has(id)) throw new RangeError('duplicate-track');
	ids.add(id);
	const count = laps ?? 1;
	if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('invalid-laps');
	const shift = offset ?? 0;
	if (!Number.isFinite(shift)) throw new RangeError('non-finite-offset');
	return { id, label: label ?? id, laps: count, offset: shift };
}

function resolveTrack(
	spec: CycleTrackSpec | FlowTrackSpec,
	durationS: number,
	ids: Set<string>
): Track {
	const timing = readTiming(spec, ids);
	if (spec.kind === 'cycle')
		return Object.freeze({ ...timing, kind: spec.kind, curve: spec.curve });
	const { run, train, gain } = spec;
	const speedMPerS = (timing.laps * train.spacingM) / durationS;
	return Object.freeze({ ...timing, kind: spec.kind, run, train, gain, speedMPerS });
}

/**
 * Validates a score and resolves its defaults. Every track repeats a whole number of laps per
 * loop, so a looping score closes without a jump. Throws RangeError for an invalid duration
 * (`invalid-duration`), still share (`invalid-still-share`), lap count (`invalid-laps`), offset
 * (`non-finite-offset`), repeated id (`duplicate-track`) or a gain that names no cycle track
 * (`unknown-gain`), and TypeError for a missing id. Returns frozen data in authored order.
 */
export function createScore(spec: ScoreSpec): Score {
	const { durationS, loop = true, tracks } = spec;
	if (!Number.isFinite(durationS) || durationS <= 0) throw new RangeError('invalid-duration');
	const stillShare = spec.stillShare ?? 0;
	if (!(stillShare >= 0 && stillShare <= 1)) throw new RangeError('invalid-still-share');
	const ids = new Set<string>();
	const resolved = tracks.map((track) => resolveTrack(track, durationS, ids));
	const cycles = new Set(resolved.flatMap(({ kind, id }) => (kind === 'cycle' ? [id] : [])));
	for (const track of resolved)
		if (track.kind === 'flow' && track.gain !== undefined && !cycles.has(track.gain))
			throw new RangeError('unknown-gain');
	return Object.freeze({ durationS, loop, stillShare, tracks: Object.freeze(resolved) });
}

function readShare(score: Score, timeS: number) {
	if (!Number.isFinite(timeS)) throw new RangeError('non-finite-time');
	if (score.loop) return readPhase(timeS, score.durationS);
	return Math.min(1, Math.max(0, timeS / score.durationS));
}

/** The phase of a track inside its current repeat. Every repeat wraps into [0, 1), so an open
 * curve starts again on each lap. Only a bounded score reaches share 1; it ends on the end of
 * its last repeat instead of the start of a next one. */
function readTrackPhase(track: Track, share: number) {
	const turns = share * track.laps + track.offset;
	const phase = turns - Math.floor(turns);
	if (share === 1 && phase === 0) return 1;
	// Rounding can lift a tiny negative turn to exactly one.
	return phase < 1 ? phase : 0;
}

function readCycle(track: CycleTrack, share: number) {
	return readCurve(track.curve, readTrackPhase(track, share));
}

function readGated(track: FlowTrack, share: number, gain: number): FlowObservation {
	const flow = readFlow(track.run, track.train, readTrackPhase(track, share));
	if (gain === 1) return flow;
	return { intensities: flow.intensities.map((value) => value * gain), heads: flow.heads };
}

function clampGain(value: number | undefined) {
	return Math.min(1, Math.max(0, value ?? 1));
}

/**
 * Reads every track at a time in seconds. A looping score wraps the time into its duration; a
 * bounded score clamps it. Cycle tracks are read first, in authored order, then flow tracks, so
 * a gain may name a cycle declared anywhere. The result depends on the score and the time only.
 * Throws RangeError for a nonfinite time. Returns detached data; `values` and `flows` have no
 * prototype, so any track id is an own key.
 */
export function readScore(score: Score, timeS: number): ScoreObservation {
	const share = readShare(score, timeS);
	const values = Object.create(null) as Record<string, number>;
	const flows = Object.create(null) as Record<string, FlowObservation>;
	for (const track of score.tracks)
		if (track.kind === 'cycle') values[track.id] = readCycle(track, share);
	for (const track of score.tracks)
		if (track.kind === 'flow')
			flows[track.id] = readGated(
				track,
				share,
				clampGain(track.gain === undefined ? undefined : values[track.gain])
			);
	return { timeS: share * score.durationS, share, values, flows };
}

/** Reads one track at a share of the score. A flow is read where its pulses leave the source:
 * at the middle of the first segment, or of the last for a backward train. */
function laneReader(score: Score, track: Track): (share: number) => number {
	if (track.kind === 'cycle') return (share) => readCycle(track, share);
	const { run, train } = track;
	const gate = score.tracks.find(({ id }) => id === track.gain);
	const source = run.segments[train.direction === 'forward' ? 0 : run.segments.length - 1];
	return (share) =>
		readFlowAt(run, train, readTrackPhase(track, share), source.distanceM) *
		clampGain(gate?.kind === 'cycle' ? readCycle(gate, share) : undefined);
}

/**
 * Reads one track at `sampleCount + 1` evenly spaced shares from 0 to 1 inclusive, for drawing it
 * as a lane of the timeline. A cycle gives its value; a flow gives the intensity of its
 * source-side segment, which shows each pulse as it leaves the source. A looping lane ends on its
 * first value. Throws RangeError for an unknown track (`unknown-track`) or a sample count that is
 * not a positive integer (`invalid-sample-count`).
 */
export function readScoreLane(score: Score, trackId: string, sampleCount: number): number[] {
	const track = score.tracks.find(({ id }) => id === trackId);
	if (!track) throw new RangeError('unknown-track');
	if (!Number.isSafeInteger(sampleCount) || sampleCount < 1)
		throw new RangeError('invalid-sample-count');
	const read = laneReader(score, track);
	return Array.from({ length: sampleCount + 1 }, (_, sample) =>
		read(score.loop && sample === sampleCount ? 0 : sample / sampleCount)
	);
}
