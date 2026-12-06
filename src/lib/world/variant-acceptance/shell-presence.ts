import { bodyAlignment } from '../../domain/module-body';
import { defaults } from '../../../config/variant-acceptance';
import { distance, interpolation, type Vec2, type Vec3 } from '../../core/geometry';
import type { TaggedBodyFace } from '../architecture-graph';
import { failed, type Measurements } from './context';
import { edges, plane, segmentGap } from './measurement-geometry';
import { insideHole, readSectionHoles } from './shell-section';
import type { AcceptanceFailure, PresenceOperation } from './types';

type Segment = readonly [Vec2, Vec2];

const none = /* Exact arithmetic: ray origin and segment parameter origin. */ 0;
const half = /* Exact arithmetic: midpoint weight. */ 0.5;

const xy = ([x, y]: Vec3): Vec2 => [x, y];
const isSide = ({ outerM }: TaggedBodyFace) =>
	Math.abs(plane(outerM).normal[2]) <= defaults.parallelTolerance;
const heights = (faces: readonly TaggedBodyFace[]) =>
	faces.flatMap(({ outerM }) => outerM.map((p) => p[2]));
const lengthOf = (segments: readonly Segment[]) =>
	segments.reduce((total, [a, b]) => total + distance(a, b), none);

function planNormal({ outerM }: TaggedBodyFace): Vec2 {
	const [x, y] = plane(outerM).normal;
	const l = Math.hypot(x, y);
	return [x / l, y / l];
}

/** The height at which a body must still be wrapped: a share of its height above its base. */
function figureHeight(faces: readonly TaggedBodyFace[]) {
	const zs = heights(faces);
	const base = Math.min(...zs);
	return base + defaults.shellFigureShare * (Math.max(...zs) - base);
}

/** The horizontal chord of a planar face at height z, if the face crosses it. */
function chord(ring: readonly Vec3[], z: number): Segment | undefined {
	const points = edges(ring).flatMap(([a, b]) =>
		a[2] < z !== b[2] < z ? [xy(interpolation(a, b, (z - a[2]) / (b[2] - a[2])))] : []
	);
	let best: Segment | undefined;
	for (const [i, a] of points.entries())
		for (const b of points.slice(i + 1))
			if (!best || distance(a, b) > distance(...best)) best = [a, b];
	return best;
}

function chords(faces: readonly TaggedBodyFace[], z: number) {
	return faces.flatMap((face) => {
		const segment = chord(face.outerM, z);
		return segment ? [segment] : [];
	});
}

/** Whether a ray from the point in the direction meets a segment. A shared endpoint counts once
 * whatever the segment orientation. */
function meets(point: Vec2, [dx, dy]: Vec2, segments: readonly Segment[]) {
	const local = ([x, y]: Vec2): Vec2 => {
		const [px, py] = [x - point[0], y - point[1]];
		return [px * dx + py * dy, dx * py - dy * px];
	};
	return segments.some((segment) => {
		const [[au, av], [bu, bv]] = segment.map(local);
		if (av > none === bv > none) return false;
		return au + ((none - av) * (bu - au)) / (bv - av) > none;
	});
}

const parallel = (a: Vec2, b: Vec2) =>
	Math.abs(a[0] * b[1] - a[1] * b[0]) < Math.sin(defaults.shellDirectionRad);

type Band = readonly [number, number];

/** The figure height, or the nearest height on the core that no declared opening of the shell
 * spans: a pierce cuts the plate ring only over its own height. */
function clearHeight(faces: readonly TaggedBodyFace[], cuts: readonly Band[]) {
	const z = figureHeight(faces);
	const zs = heights(faces);
	const [base, top] = [Math.min(...zs), Math.max(...zs)];
	const step = bodyAlignment.positionToleranceM;
	const open = (height: number) => cuts.every(([low, high]) => height < low || height > high);
	const candidates = [z, ...cuts.flatMap(([low, high]) => [low - step, high + step])].filter(
		(height) => height > base && height < top && open(height)
	);
	return candidates.reduce(
		(best, height) => (Math.abs(height - z) < Math.abs(best - z) ? height : best),
		candidates[0] ?? z
	);
}

/** Every core sits inside the shell at its own figure height: each core corner lies in a hole
 * of the united plate cut, and no plate comes closer than the outline gap. */
function enclosure(
	{ id, body }: Readonly<{ id: string; body: string }>,
	sides: readonly TaggedBodyFace[],
	cores: readonly TaggedBodyFace[][],
	{ solids, openings }: Pick<Measurements, 'solids' | 'openings'>
) {
	const cuts = openings
		.filter(({ host }) => host.body === body)
		.map(({ rimM }): Band => {
			const zs = rimM.map((point) => point[2]);
			return [Math.min(...zs), Math.max(...zs)];
		});
	return cores.flatMap((faces) => {
		const z = clearHeight(faces, cuts);
		const core = chords(faces.filter(isSide), z);
		const shell = chords(sides, z);
		const holes = readSectionHoles(solids, body, z);
		const open = core.flat().some((point) => !insideHole(point, holes));
		if (!shell.length || !core.length || open)
			return [failed('presence:shell', [id], 'Shell does not enclose its core at figure height')];
		const gap = Math.min(
			...core.flatMap(([a, b]) => shell.map(([c, d]) => segmentGap(a, b, c, d)))
		);
		return gap >= defaults.shellOutlineGapM
			? []
			: [failed('presence:shell', [id], 'Shell outline touches its core', gap)];
	});
}

/** Share of the shell outline at figure height running in no core face direction. A uniform
 * offset copy of the core outline measures zero; a turn or a chamfer raises it. */
function independence(sides: readonly TaggedBodyFace[], coreFaces: readonly TaggedBodyFace[]) {
	const directions = coreFaces.filter(isSide).map(planNormal);
	const shell = chords(sides, figureHeight(coreFaces));
	const free = shell.filter(([a, b]) => {
		const along: Vec2 = [(b[0] - a[0]) / distance(a, b), (b[1] - a[1]) / distance(a, b)];
		return !directions.some(([x, y]) => parallel([-y, x], along));
	});
	const total = lengthOf(shell);
	return total > none ? lengthOf(free) / total : none;
}

/** Whether a ray along the face normal leaves the shell at height z: true for an outer face. */
function facesOut(face: TaggedBodyFace, z: number, shell: readonly Segment[]) {
	const segment = chord(face.outerM, z);
	if (!segment) return false;
	const normal = planNormal(face);
	const [[ax, ay], [bx, by]] = segment;
	const step = defaults.geometryToleranceM;
	const start: Vec2 = [
		ax + half * (bx - ax) + step * normal[0],
		ay + half * (by - ay) + step * normal[1]
	];
	return !meets(start, normal, shell);
}

/** Distinct outward directions of wide outer faces whose top rises the rim height above the
 * core. Outer faces are told apart from inner ones at figure height, where the ring is closed. */
function raisedDirections(sides: readonly TaggedBodyFace[], coreFaces: readonly TaggedBodyFace[]) {
	const rimZ = Math.max(...heights(coreFaces)) + defaults.shellRimHeightM;
	const figureZ = figureHeight(coreFaces);
	const shell = chords(sides, figureZ);
	const same = Math.cos(defaults.shellDirectionRad);
	const found: Vec2[] = [];
	for (const face of sides) {
		const rim = chord(face.outerM, rimZ);
		const normal = planNormal(face);
		if (
			!rim ||
			distance(...rim) < defaults.shellRimFaceWidthM ||
			!facesOut(face, figureZ, shell) ||
			found.some(([x, y]) => x * normal[0] + y * normal[1] >= same)
		)
			continue;
		found.push(normal);
	}
	return found.length;
}

/** FORM-16: the shell is its own figure. It stands in its own frame, encloses each core at
 * figure height with clearance, is no offset copy of the core outline and rises above the core
 * on several outward faces. A parapet that stops short of the figure height fails. */
export function shell(
	{ id, body, core }: Extract<PresenceOperation, { kind: 'shell' }>,
	measurements: Measurements
): AcceptanceFailure[] {
	const { bodyFaces } = measurements;
	const shellFaces = bodyFaces.get(body)?.filter(({ role }) => role === 'shell') ?? [];
	if (
		!shellFaces.length ||
		!core.length ||
		core.includes(body) ||
		core.some((name) => !bodyFaces.has(name))
	) {
		return [failed('presence:shell', [id], 'Shell or selected core has no tagged geometry')];
	}
	const cores = core.map((name) => bodyFaces.get(name) ?? []);
	const coreFaces = cores.flat();
	const coreFrames = new Set(coreFaces.map(({ frame }) => frame));
	const sides = shellFaces.filter(isSide);
	const share = independence(sides, coreFaces);
	const raised = raisedDirections(sides, coreFaces);
	return [
		...(shellFaces.some(({ frame }) => coreFrames.has(frame))
			? [failed('presence:shell', [id], 'Shell shares a frame with its core')]
			: []),
		...enclosure({ id, body }, sides, cores, measurements),
		...(share < defaults.shellIndependentShare
			? [failed('presence:shell', [id], 'Shell outline is an offset copy of its core', share)]
			: []),
		...(raised < defaults.shellRimFaceCount
			? [
					failed(
						'presence:shell',
						[id],
						'Too few exterior shell facets rise above the core',
						raised
					)
				]
			: [])
	];
}
