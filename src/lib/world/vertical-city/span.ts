import { defaults } from '../../../config/vertical-city';
import { displacement, dotProduct, scaled, sum, type Vec2, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { contains, rectangle } from './polygon';
import type {
	BuildingPort,
	PortOpening,
	VerticalSection,
	VerticalSolid,
	VerticalSpan
} from './types';

const walk: VerticalSection = Object.freeze({
	kind: 'people',
	widthM: defaults.walkingWidthM,
	heightM: defaults.headroomM,
	slabM: defaults.deckM,
	wallM: defaults.wallM
});
const pipe: VerticalSection = Object.freeze({
	kind: 'pipe',
	diameterM: defaults.pipeDiameterM,
	clearanceM: defaults.pipeClearanceM
});

function profile(section: VerticalSection) {
	if (section.kind === 'people') {
		return {
			half: section.widthM / 2 + section.wallM,
			lower: -section.slabM,
			upper: section.heightM + section.wallM
		};
	}
	const radius = section.diameterM / 2 + section.clearanceM;
	return { half: radius, lower: -radius, upper: radius };
}

function end(
	port: BuildingPort,
	run: Vec3,
	offset: Vec3,
	grade: number,
	lower: number,
	upper: number
) {
	const { frame, aperture } = port.object;
	const shift = -dotProduct(offset, frame.normal) / dotProduct(run, frame.normal);
	const delta = sum(offset, scaled(run, shift));
	const u = dotProduct(delta, frame.u);
	const rise = shift * grade;
	const point = sum(frame.origin, delta);
	if (
		!contains(aperture, [
			[u, lower + rise],
			[u, upper + rise]
		])
	)
		return;
	return { point, u, low: lower + rise, high: upper + rise };
}

function ends(port: BuildingPort, run: Vec3, side: Vec3, grade: number, section: VerticalSection) {
	const { half, lower, upper } = profile(section);
	const a = end(port, run, scaled(side, -half), grade, lower, upper);
	const b = end(port, run, scaled(side, half), grade, lower, upper);
	if (!a || !b) return;
	const opening: PortOpening = {
		id: port.id,
		owner: port.object.owner,
		cellId: port.cellId,
		side: port.side,
		origin: port.object.frame.origin,
		leftM: Math.min(a.u, b.u),
		rightM: Math.max(a.u, b.u),
		bottomM: Math.min(a.low, b.low),
		topM: Math.max(a.high, b.high)
	};
	if (
		!contains(
			port.object.aperture,
			rectangle(opening.leftM, opening.rightM, opening.bottomM, opening.topM)
		)
	)
		return;
	return { a: a.point, b: b.point, opening };
}

function compatibleAccess(a: BuildingPort, b: BuildingPort) {
	if (a.object.role === 'people') return a.access.kind === 'people' && b.access.kind === 'people';
	return (
		a.access.kind === 'service' &&
		b.access.kind === 'service' &&
		a.access.direction !== b.access.direction &&
		a.access.riser.length > 1 &&
		b.access.riser.length > 1
	);
}

function compatible(a: BuildingPort, b: BuildingPort) {
	return (
		a.state === 'exposed' &&
		b.state === 'exposed' &&
		a.object.owner !== b.object.owner &&
		a.object.role === b.object.role &&
		compatibleAccess(a, b)
	);
}

function outwardPair(a: BuildingPort, b: BuildingPort) {
	return a.access.kind === 'service' && a.access.direction === 'in' ? [b, a] : [a, b];
}

export function facingPair(
	a: BuildingPort,
	b: BuildingPort,
	minDot: number = defaults.minNormalDot
) {
	if (!compatible(a, b)) return;
	[a, b] = outwardPair(a, b);
	const start = a.object.frame.origin;
	const finish = b.object.frame.origin;
	const [dx, dy, dz] = displacement(start, finish);
	const horizontal = Math.hypot(dx, dy);
	const distanceM = Math.hypot(horizontal, dz);
	if (horizontal < defaults.minSpanM || distanceM > defaults.maxSpanM) return;
	const grade = dz / horizontal;
	if (Math.abs(grade) > defaults.maxGradeRatio) return;
	const run: Vec3 = /* Exact arithmetic: the projected span runs in XY. */ [
		dx / horizontal,
		dy / horizontal,
		0
	];
	if (
		dotProduct(a.object.frame.normal, run) < minDot ||
		dotProduct(b.object.frame.normal, run) > -minDot
	)
		return;
	if (
		![a, b].every(
			({ object }) =>
				Math.abs(object.frame.normal[2]) <= defaults.toleranceM &&
				Math.abs(object.frame.v[2] - 1) <= defaults.toleranceM
		)
	)
		return;
	return { a, b, start, finish, run, grade, rank: Math.round(distanceM / defaults.toleranceM) };
}

export function proposal(pair: NonNullable<ReturnType<typeof facingPair>>) {
	const { a, b, start, finish, run, grade, rank } = pair;
	const role = a.object.role;
	const side: Vec3 = /* Exact arithmetic: the transverse axis lies in XY. */ [-run[1], run[0], 0];
	const section = role === 'people' ? walk : pipe;
	const from = ends(a, run, side, grade, section);
	const to = ends(b, run, side, grade, section);
	if (!from || !to) return;
	const id = encodeKey([role, ...[a.id, b.id].sort()]);
	const outline = [from.a, to.a, to.b, from.b].map(([x, y]): Vec2 => [x, y]);
	// The horizontal polygon ends on both docking planes. The vertical envelope is
	// conservative for graded runs, including their oblique endpoint sections.
	const { lower, upper } = profile(section);
	const sweep: VerticalSolid = {
		id,
		outline,
		bottom: Math.min(start[2] + from.opening.bottomM, finish[2] + to.opening.bottomM),
		top: Math.max(start[2] + from.opening.topM, finish[2] + to.opening.topM),
		slope: {
			origin: [start[0], start[1]],
			gradient: [grade * run[0], grade * run[1]],
			bottom: start[2] + lower,
			top: start[2] + upper
		}
	};
	const span: VerticalSpan = {
		id,
		role,
		ports: [a, b],
		centerline: [start, finish],
		section,
		sweep
	};
	return {
		span,
		openings: [from.opening, to.opening],
		rank
	};
}
