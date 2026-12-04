import {
	distance,
	isFiniteVector,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	measurePointSegmentDistance,
	type Vec2
} from '../../core/geometry';
import { defaults } from '../../../config/transit-line';
import type { LevelRailSurvey, RailAlignment, RailCorridor, RailObstacle } from './types';

// Exact arithmetic: the transverse axis starts at a signed zero offset.
export function frame([start, end]: RailCorridor) {
	const dx = end[0] - start[0];
	const dy = end[1] - start[1];
	const lengthM = Math.hypot(dx, dy);
	if (!Number.isFinite(lengthM) || lengthM <= 0) throw new RangeError('Invalid rail corridor');
	const u = dx / lengthM;
	const v = dy / lengthM;
	return {
		lengthM,
		at: (along: number, across = /* Exact arithmetic: centerline offset is zero. */ 0): Vec2 => [
			start[0] + u * along - v * across,
			start[1] + v * along + u * across
		],
		locate: ([x, y]: Vec2): Vec2 => [
			(x - start[0]) * u + (y - start[1]) * v,
			(y - start[1]) * u - (x - start[0]) * v
		]
	};
}

export type Frame = ReturnType<typeof frame>;

function alignmentFrame(segments: readonly Frame[]): Frame {
	if (segments.length === 1) return segments[0];
	let lengthM = 0;
	const spans = segments.map((segment) => {
		const startM = lengthM;
		lengthM += segment.lengthM;
		return { segment, startM, endM: lengthM };
	});
	if (!Number.isFinite(lengthM)) throw new RangeError('Invalid rail alignment length');
	return {
		lengthM,
		at(along, across) {
			const span = spans.find(({ endM }) => along < endM) ?? spans[spans.length - 1];
			return span.segment.at(along - span.startM, across);
		},
		locate(point) {
			let bestDistance = Infinity;
			let best: Vec2 = /* Exact arithmetic: initialize at the start with no nearest segment. */ [
				0,
				Infinity
			];
			for (const [i, { segment, startM }] of spans.entries()) {
				const [along, across] = segment.locate(point);
				const clamped = Math.max(0, Math.min(segment.lengthM, along));
				const gap = Math.hypot(along - clamped, across);
				if (gap >= bestDistance) continue;
				bestDistance = gap;
				// Extrapolate only beyond the two terminals, for the survey's approach reach checks.
				const outside =
					(i === 0 && along < 0) || (i === spans.length - 1 && along > segment.lengthM);
				best = outside ? [startM + along, across] : [startM + clamped, across < 0 ? -gap : gap];
			}
			return best;
		}
	};
}

function sampledRadius([ax, ay]: Vec2, [bx, by]: Vec2, c: Vec2) {
	const [cx, cy] = c;
	const ab = Math.hypot(bx - ax, by - ay);
	const bc = distance([bx, by], c);
	const ac = distance([ax, ay], c);
	const ux = (bx - ax) / ab;
	const uy = (by - ay) / ab;
	const vx = (cx - bx) / bc;
	const vy = (cy - by) / bc;
	const sine = Math.abs(ux * vy - uy * vx);
	// A straight continuation has infinite radius. A reversal has no usable bend radius.
	if (sine === 0) return ux * vx + uy * vy < 0 ? 0 : Infinity;
	return ac / (2 * sine);
}

function near({ outline }: RailObstacle, frame: Frame, reachM: number) {
	const coords = outline.map(frame.locate);
	return (
		coords.some(([u]) => u >= 0) &&
		coords.some(([u]) => u <= frame.lengthM) &&
		coords.some(([, v]) => v >= -reachM) &&
		coords.some(([, v]) => v <= reachM)
	);
}

// A closed capsule around the centerline covers the slab, piers and lateral clearance.
export function touchesObstacle(a: Vec2, b: Vec2, { outline }: RailObstacle, radius: number) {
	return (
		isPointInsideSimpleRing(a, outline) ||
		outline.some((c, i) => {
			const d = outline[(i + 1) % outline.length];
			return (
				isSegmentIntersection(a, b, c, d) ||
				measurePointSegmentDistance(c, a, b) <= radius ||
				measurePointSegmentDistance(a, c, d) <= radius ||
				measurePointSegmentDistance(b, c, d) <= radius
			);
		})
	);
}

export function surveyAlignment(
	points: RailAlignment,
	survey: Omit<LevelRailSurvey, 'alignments'>,
	minimumRadiusM: number
) {
	if (points.length < 2 || [...points].some((point) => !isFiniteVector(point, 2)))
		throw new RangeError('Invalid rail alignment points');
	let radiusM = Infinity;
	const segments = points.slice(1).map((end, i) => {
		const segment = frame([points[i], end]);
		if (i > 0) radiusM = Math.min(radiusM, sampledRadius(points[i - 1], points[i], end));
		return segment;
	});
	if (radiusM < minimumRadiusM) return;
	const axis = alignmentFrame(segments);
	let wetRuns = 0;
	let wet = false;
	let heightM = -Infinity;
	let lowM = Infinity;
	const sample = (point: Vec2) => {
		const ground = survey.readGround(...point);
		heightM = Math.max(heightM, ground.heightM);
		lowM = Math.min(lowM, ground.heightM);
		const nextWet = ground.dryClearanceM <= 0;
		if (nextWet && !wet) wetRuns++;
		wet = nextWet;
	};
	let previous = points[0];
	sample(previous);
	for (const [index, segment] of segments.entries()) {
		const { lengthM } = segment;
		const count = Math.ceil(lengthM / defaults.surveyStepM);
		for (let i = 1; i <= count; i++) {
			const point = i === count ? points[index + 1] : segment.at((i * lengthM) / count);
			const upperM = survey.readSpanUpperM(
				previous,
				point,
				survey.constraints?.maximumViaductRiseM === undefined ? undefined : defaults.railWidthM / 2
			);
			if (!Number.isFinite(upperM)) throw new RangeError('Expected a finite terrain span bound');
			heightM = Math.max(heightM, upperM);
			previous = point;
			sample(point);
		}
	}
	for (const obstacle of survey.obstacles ?? []) {
		if (!Number.isFinite(obstacle.topM))
			throw new RangeError('Expected a finite rail obstacle top');
		if (
			survey.constraints?.maximumViaductRiseM === undefined &&
			segments.some((segment) => near(obstacle, segment, survey.dockReachM))
		)
			heightM = Math.max(heightM, obstacle.topM);
	}
	return { axis, heightM, lowM, wetRuns, radiusM };
}
