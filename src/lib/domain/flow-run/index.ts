/** Module: Divides a metric run into segments and moves pulse trains along it. */
import { defaults } from '../../../config/flow-run';
import { distance, isFiniteVector, type Vec3 } from '../../core/geometry';
import { defineCurve, readCurve, type Curve } from '../../core/time-curve';

/** A caller-addressed centerline in meters with Z up, and the target length of its segments. */
export type FlowRunSpec = Readonly<{
	id: string;
	points: readonly Vec3[];
	segmentLengthM?: number;
}>;

/** One straight piece of a run. `distanceM` is the arc length from the run's start to its middle. */
export type FlowSegment = Readonly<{
	index: number;
	from: Vec3;
	to: Vec3;
	distanceM: number;
	lengthM: number;
}>;

/** A detached, frozen run with segments in order from its first point to its last. */
export type FlowRun = Readonly<{
	id: string;
	points: readonly Vec3[];
	lengthM: number;
	segments: readonly FlowSegment[];
}>;

/** Pulses that follow each other at one spacing. `profile` is an open curve of intensity from
 * the head (0) to the tail (1); it defaults to a short rise and a long fade. */
export type PulseTrainSpec = Readonly<{
	spacingM: number;
	lengthM: number;
	profile?: Curve;
	direction?: 'forward' | 'backward';
}>;

/** A validated, frozen pulse train. */
export type PulseTrain = Readonly<Required<PulseTrainSpec>>;

/** The front of one pulse on a run, with its arc length from the run's start. */
export type FlowHead = Readonly<{ distanceM: number; point: Vec3 }>;

/** Intensity in [0, 1] per segment in segment order, and the pulse heads now on the run in
 * travel order from the source. */
export type FlowObservation = Readonly<{
	intensities: readonly number[];
	heads: readonly FlowHead[];
}>;

const head = /* Exact arithmetic: a profile starts at the pulse head. */ 0;
const tail = /* Exact arithmetic: a profile ends at the pulse tail. */ 1;
const dark = /* Exact arithmetic: no intensity. */ 0;
const full = /* Exact arithmetic: full intensity. */ 1;

const defaultProfile = defineCurve(
	[
		{ at: head, value: dark },
		{ at: defaults.flowPulseAttackShare, value: full, ease: 'out' },
		{ at: tail, value: dark, ease: 'smooth' }
	],
	{ closed: false }
);

function readPositive(value: number, code: string) {
	if (!Number.isFinite(value) || value <= 0) throw new RangeError(code);
	return value;
}

/** A point on an edge. A coordinate both ends share stays exactly that value. */
function pointBetween(from: Vec3, to: Vec3, share: number): Vec3 {
	return [
		from[0] + (to[0] - from[0]) * share,
		from[1] + (to[1] - from[1]) * share,
		from[2] + (to[2] - from[2]) * share
	];
}

function divideEdge(a: Vec3, b: Vec3, startM: number, target: number, into: FlowSegment[]) {
	const lengthM = distance(a, b);
	if (lengthM === 0) throw new RangeError('zero-length-edge');
	const count = Math.max(1, Math.round(lengthM / target));
	const pieceM = lengthM / count;
	let from = a;
	for (let piece = 0; piece < count; piece++) {
		// Neighbors share one endpoint value, and an edge ends exactly on its vertex.
		const to = piece + 1 === count ? b : pointBetween(a, b, (piece + 1) / count);
		into.push(
			Object.freeze({
				index: into.length,
				from,
				to,
				distanceM: startM + (piece + 0.5) * pieceM,
				lengthM: pieceM
			})
		);
		from = to;
	}
	return lengthM;
}

/**
 * Divides a polyline of at least two finite points into straight segments. Each edge is cut into
 * equal pieces nearest the target length, at least one, so no segment crosses a vertex. The target
 * defaults to the configured segment length. Throws TypeError for a missing id or malformed points
 * and RangeError for a zero-length edge (`zero-length-edge`) or a target that is not positive
 * (`invalid-segment-length`). Returns detached, frozen data and leaves the input untouched.
 */
export function createFlowRun(spec: FlowRunSpec): FlowRun {
	const { id, points, segmentLengthM = defaults.flowSegmentLengthM } = spec;
	if (typeof id !== 'string' || id.length === 0) throw new TypeError('missing-run-id');
	if (!Array.isArray(points) || points.length < 2) throw new TypeError('too-few-run-points');
	const target = readPositive(segmentLengthM, 'invalid-segment-length');
	const vertices = points.map((point: Vec3): Vec3 => {
		if (!isFiniteVector(point, 3)) throw new TypeError('invalid-run-point');
		return Object.freeze([point[0], point[1], point[2]] as const);
	});
	const segments: FlowSegment[] = [];
	let lengthM = 0;
	for (let index = 1; index < vertices.length; index++)
		lengthM += divideEdge(vertices[index - 1], vertices[index], lengthM, target, segments);
	return Object.freeze({
		id,
		points: Object.freeze(vertices),
		lengthM,
		segments: Object.freeze(segments)
	});
}

/**
 * Validates a pulse train and resolves its defaults. Throws RangeError unless spacing and length
 * are positive and finite (`invalid-spacing`, `invalid-pulse-length`) and the pulse fits its
 * spacing (`pulse-longer-than-spacing`).
 */
export function createPulseTrain(spec: PulseTrainSpec): PulseTrain {
	const spacingM = readPositive(spec.spacingM, 'invalid-spacing');
	const lengthM = readPositive(spec.lengthM, 'invalid-pulse-length');
	if (lengthM > spacingM) throw new RangeError('pulse-longer-than-spacing');
	return Object.freeze({
		spacingM,
		lengthM,
		profile: spec.profile ?? defaultProfile,
		direction: spec.direction ?? 'forward'
	});
}

/** The point at an arc length from the run's start, clamped to the run. */
function pointAlong(run: FlowRun, distanceM: number): Vec3 {
	for (const { from, to, distanceM: middleM, lengthM } of run.segments) {
		const startM = middleM - lengthM / 2;
		if (distanceM < startM + lengthM)
			return pointBetween(from, to, Math.max(0, (distanceM - startM) / lengthM));
	}
	return run.points[run.points.length - 1];
}

function wrapDistance(distanceM: number, spacingM: number) {
	const rest = distanceM - Math.floor(distanceM / spacingM) * spacingM;
	return rest >= 0 && rest < spacingM ? rest : 0;
}

/**
 * Reads a pulse train on a run at a phase in spacings: at phase 0 a head leaves the source, and
 * one whole phase later the next head does. Heads continue beyond both ends, so pulses enter and
 * leave without a jump and the reading repeats with period 1. A segment takes the profile value at
 * its middle. A backward train starts at the run's last point. Throws RangeError for a nonfinite
 * phase. Returns detached arrays.
 */
export function readFlow(run: FlowRun, train: PulseTrain, phase: number): FlowObservation {
	if (!Number.isFinite(phase)) throw new RangeError('non-finite-phase');
	const { spacingM, lengthM, profile, direction } = train;
	const leadM = wrapDistance(phase * spacingM, spacingM);
	const travelled = (fromStartM: number) =>
		direction === 'forward' ? fromStartM : run.lengthM - fromStartM;
	const intensities = run.segments.map(({ distanceM }) => {
		const behindM = wrapDistance(leadM - travelled(distanceM), spacingM);
		return behindM < lengthM ? readCurve(profile, behindM / lengthM) : 0;
	});
	const heads: FlowHead[] = [];
	for (let travelM = leadM; travelM < run.lengthM; travelM += spacingM) {
		const distanceM = travelled(travelM);
		heads.push({ distanceM, point: pointAlong(run, distanceM) });
	}
	return { intensities, heads };
}
