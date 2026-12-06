import type { Vec2 } from '../../core/geometry';
import { angleDifference, compareAngles, cross2, dot2, reportedAngle } from './angle';
import { ringIndex, type Profile, type Ring } from './profile';
import { rigidFrames, type Frame } from './rigid-frame';
import type { PanelAssignment } from './types';

export type Limits = { lengthM: number; angle: Vec2 | undefined; allowMirror: boolean };

type Deviation = { lengthM: number; angle: Vec2 };
type AlignedRing = { shift: number; direction: number };
type MatchCandidate = { assignment: PanelAssignment; deviation: Deviation; bAxis: Vec2 };

const identityAngle: Vec2 = /* Exact arithmetic: cosine and sine of zero. */ [1, 0];
const noDeviation: Deviation = {
	lengthM: /* Exact arithmetic: zero difference between identical lengths. */ 0,
	angle: identityAngle
};
const direct = /* Exact arithmetic: preserve a positive orientation. */ 1;
const mirrored = /* Exact arithmetic: invert the orientation. */ -1;

function alignedIndex(index: number, size: number, { shift, direction }: AlignedRing) {
	return ringIndex(shift + direction * index, size);
}

function edgeIndex(index: number, size: number, alignment: AlignedRing) {
	return alignedIndex(index + Number(alignment.direction < 0), size, alignment);
}

function largestDeviation(a: Deviation, b: Deviation): Deviation {
	return {
		lengthM: Math.max(a.lengthM, b.lengthM),
		angle: compareAngles(a.angle, b.angle) >= 0 ? a.angle : b.angle
	};
}

function ringDeviation(a: Ring, b: Ring, alignment: AlignedRing, limits: Limits) {
	const size = a.points.length;
	let maximum = noDeviation;
	for (let i = 0; i < size; i++) {
		const edgeB = b.edges[edgeIndex(i, size, alignment)];
		const lengthM = Math.abs(a.edges[i].lengthM - edgeB.lengthM);
		if (lengthM > limits.lengthM) return undefined;
		const angle = angleDifference(a.turns[i], b.turns[alignedIndex(i, size, alignment)]);
		if (limits.angle && compareAngles(angle, limits.angle) > 0) return undefined;
		maximum = largestDeviation(maximum, { lengthM, angle });
	}
	return maximum;
}

function framePoint([x, y]: Vec2, { origin, xAxis, handedness }: Frame): Vec2 {
	const fromOrigin: Vec2 = [x - origin[0], y - origin[1]];
	return [dot2(xAxis, fromOrigin), handedness * cross2(xAxis, fromOrigin)];
}

function placedOpening(
	a: Ring,
	b: Ring,
	frames: { representative: Frame; member: Frame },
	limits: Limits
) {
	const size = a.points.length;
	if (size !== b.points.length) return undefined;
	const direction = a.winding * b.winding * frames.representative.handedness;
	const aPoints = a.points.map((point) => framePoint(point, frames.representative));
	const bPoints = b.points.map((point) => framePoint(point, frames.member));
	for (let shift = 0; shift < size; shift++) {
		const alignment = { shift, direction };
		const placed = aPoints.every(([x, y], i) => {
			const [bx, by] = bPoints[alignedIndex(i, size, alignment)];
			return Math.hypot(x - bx, y - by) <= limits.lengthM;
		});
		if (!placed) continue;
		const deviation = ringDeviation(a, b, alignment, limits);
		if (deviation) return deviation;
	}
	return undefined;
}

function openingDeviation(
	a: Profile,
	b: Profile,
	frames: { representative: Frame; member: Frame },
	limits: Limits
) {
	const candidates = a.openings.map((hole) =>
		b.openings.map((member) => placedOpening(hole, member, frames, limits))
	);
	const owners = Array<number | undefined>(b.openings.length).fill(undefined);
	// Assign one member opening per representative opening, moving previous matches when needed.
	function assign(source: number, seen: Set<number>): boolean {
		for (const [target, deviation] of candidates[source].entries()) {
			if (!deviation || seen.has(target)) continue;
			seen.add(target);
			const previous = owners[target];
			if (previous !== undefined && !assign(previous, seen)) continue;
			owners[target] = source;
			return true;
		}
		return false;
	}

	let maximum = noDeviation;
	for (const source of a.openings.keys()) if (!assign(source, new Set())) return undefined;
	for (const [target, source] of owners.entries()) {
		const deviation = source === undefined ? undefined : candidates[source][target];
		if (deviation) maximum = largestDeviation(maximum, deviation);
	}
	return maximum;
}

function betterCandidate(candidate: MatchCandidate, current: MatchCandidate): boolean {
	if (candidate.deviation.lengthM !== current.deviation.lengthM)
		return candidate.deviation.lengthM < current.deviation.lengthM;
	const angleOrder = compareAngles(candidate.deviation.angle, current.deviation.angle);
	if (angleOrder !== 0) return angleOrder < 0;
	if (candidate.bAxis[0] !== current.bAxis[0]) return candidate.bAxis[0] > current.bAxis[0];
	return candidate.bAxis[1] > current.bAxis[1];
}

function matchAt(
	a: Profile,
	b: Profile,
	shift: number,
	handedness: number,
	limits: Limits
): MatchCandidate | undefined {
	const direction = a.boundary.winding * b.boundary.winding * handedness;
	const alignment = { shift, direction };
	const boundary = ringDeviation(a.boundary, b.boundary, alignment, limits);
	if (!boundary) return undefined;
	const { representative, member, bAxis } = rigidFrames(
		a.boundary,
		b.boundary,
		alignment,
		handedness
	);
	const openings = openingDeviation(a, b, { representative, member }, limits);
	if (!openings) return undefined;
	const deviation = largestDeviation(boundary, openings);
	return {
		assignment: {
			archetypeId: a.panel.id,
			cyclicShift: shift,
			reversed: direction < 0,
			mirrored: handedness < 0,
			rotationRad: Math.atan2(bAxis[1], bAxis[0]),
			maxEdgeLengthDeviationM: deviation.lengthM,
			maxAngleDeviationRad: reportedAngle(deviation.angle)
		},
		deviation,
		bAxis
	};
}

function bestForHandedness(
	a: Profile,
	b: Profile,
	handedness: number,
	limits: Limits
): PanelAssignment | undefined {
	let best: MatchCandidate | undefined;
	for (let shift = 0; shift < a.boundary.points.length; shift++) {
		const matched = matchAt(a, b, shift, handedness, limits);
		if (matched && (!best || betterCandidate(matched, best))) best = matched;
	}
	return best?.assignment;
}

export function matchProfile(a: Profile, b: Profile, limits: Limits): PanelAssignment | undefined {
	if (a.panel.role !== b.panel.role || a.boundary.points.length !== b.boundary.points.length)
		return undefined;
	if (a.openings.length !== b.openings.length) return undefined;
	const directMatch = bestForHandedness(a, b, direct, limits);
	if (directMatch || !limits.allowMirror) return directMatch;
	return bestForHandedness(a, b, mirrored, limits);
}
