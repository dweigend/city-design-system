import { defaults } from '../../../config/movement-network';
import {
	crossProduct,
	displacement,
	dotProduct,
	isFiniteVector,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import {
	createMeshObject,
	mesh,
	readRibbonRim,
	squareSegment,
	type Mesh,
	type MeshShape
} from '../../core/mesh';
import type { Anchor } from '../../core/object';
import { drawStair } from './stair';

/** The open side of an external run, seen in its direction of travel. */
export type StairRailSide = 'left' | 'right';

/** One external stair run as a centerline in meters: level pieces are landings, inclined pieces
 * are flights. Pieces at or below the ground elevation are paved ground and stay undrawn. */
export type ExternalStairRun = Readonly<{
	id: string;
	points: readonly Vec3[];
	widthM: number;
	groundZ: number;
	/** The side that receives a handrail; omitted for a run without a rail. */
	rail?: StairRailSide;
	/** A solid plinth fills the space from the run down to the ground. */
	plinth?: boolean;
}>;

/** Risers, treads and going of one flight that climbs a rise within a facade length. */
export type StairFlight = Readonly<{ risers: number; goingM: number; treadM: number }>;

const levelTolerance = defaults.stairLevelToleranceM;

/** Fits one flight to its rise: the fewest risers within the maximum riser height, with treads
 * as long as the facade allows but never longer than the walkable maximum. Returns nothing when
 * even the shortest treads need more length than is available. */
export function readStairFlight(riseM: number, availableM: number): StairFlight | undefined {
	if (!(riseM > 0) || !Number.isFinite(riseM) || !Number.isFinite(availableM)) return undefined;
	const risers = Math.ceil(riseM / defaults.stairRiseM - levelTolerance);
	const treadM = Math.min(defaults.treadMaxM, availableM / risers);
	if (treadM < defaults.treadMinM) return undefined;
	return { risers, goingM: treadM * risers, treadM };
}

const level = (a: Vec3, b: Vec3) => Math.abs(a[2] - b[2]) <= levelTolerance;
const above = (point: Vec3, groundZ: number) => point[2] > groundZ + levelTolerance;

function checkRun({ points, widthM, groundZ }: ExternalStairRun) {
	if (!(widthM > 0) || !Number.isFinite(widthM)) throw new RangeError('Invalid stair width');
	if (!Number.isFinite(groundZ)) throw new RangeError('Invalid stair ground elevation');
	if (points.length < 2) throw new RangeError('Expected two or more stair points');
	for (const [i, point] of points.entries()) {
		if (!isFiniteVector(point, 3))
			throw new RangeError(`Stair point ${i} requires finite XYZ coordinates`);
		const previous = points[i - 1];
		if (previous && previous[0] === point[0] && previous[1] === point[1])
			throw new RangeError('A stair requires horizontal length for each piece');
	}
}

/** Consecutive level pieces above ground as polylines, so landings miter at facade corners. */
function readLandings(points: readonly Vec3[], groundZ: number) {
	const landings: Vec3[][] = [];
	let open: Vec3[] | undefined;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		if (!level(a, b) || !above(a, groundZ)) {
			open = undefined;
			continue;
		}
		if (!open) {
			open = [a];
			landings.push(open);
		}
		open.push(b);
	}
	return landings;
}

function drawTreads(body: Mesh, { points, widthM, groundZ }: ExternalStairRun) {
	for (const landing of readLandings(points, groundZ))
		body.ribbon(landing, widthM, defaults.deckThicknessM);
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		if (level(a, b)) continue;
		drawStair(body, [a, b], widthM);
		// The stringer's top runs through every nosing, so its waist hides the stepped soffit.
		body.ribbon([a, b], widthM, defaults.deckThicknessM);
	}
}

function mean(points: readonly Vec3[]): Vec3 {
	return scaled(points.reduce(sum), 1 / points.length);
}

function readBlockFaces(top: readonly Vec3[], bottom: readonly Vec3[]) {
	return [
		top,
		bottom,
		...top.map((point, i) => {
			const j = (i + 1) % top.length;
			return [point, top[j], bottom[j], bottom[i]];
		})
	];
}

/** Appends one closed hexahedron given its top and bottom corner loops, faces turned outward. */
function appendBlock(body: Mesh, top: readonly Vec3[], bottom: readonly Vec3[]) {
	const centre = mean([...top, ...bottom]);
	const faces = readBlockFaces(top, bottom);
	const positions: number[] = [];
	const indices: number[] = [];
	for (const face of faces) {
		const [a, b, c] = face;
		const normal = crossProduct(displacement(a, b), displacement(a, c));
		const outward = dotProduct(normal, displacement(centre, mean(face))) >= 0;
		const loop = outward ? face : face.toReversed();
		const start = positions.length / 3;
		positions.push(...loop.flat());
		for (let k = 1; k + 1 < loop.length; k++) indices.push(start, start + k, start + k + 1);
	}
	const shape: MeshShape = { kind: 'mesh', positions, indices };
	body.append(shape);
}

function drawPlinth(body: Mesh, { points, widthM, groundZ }: ExternalStairRun) {
	const flat = /* Exact arithmetic: a plan outline has no thickness. */ 0;
	const rims = points.map((_, i) => readRibbonRim(points, i, widthM, flat));
	const ground = (point: Vec3): Vec3 => [point[0], point[1], groundZ];
	for (let i = 1; i < points.length; i++) {
		if (!above(points[i - 1], groundZ) && !above(points[i], groundZ)) continue;
		const [al, ar] = rims[i - 1];
		const [bl, br] = rims[i];
		const top = [al, bl, br, ar];
		appendBlock(body, top, top.map(ground));
	}
}

function railLine(points: readonly Vec3[], widthM: number, side: StairRailSide) {
	const offset = widthM - defaults.railInsetM * /* Exact arithmetic: both rims. */ 2;
	const flat = /* Exact arithmetic: a rail line has no thickness. */ 0;
	return points.map((_, i) => readRibbonRim(points, i, offset, flat)[side === 'left' ? 0 : 1]);
}

function drawRail(body: Mesh, run: ExternalStairRun, side: StairRailSide) {
	const { points, groundZ } = run;
	const line = railLine(points, run.widthM, side);
	const lift = (point: Vec3): Vec3 => [point[0], point[1], point[2] + defaults.railHeightM];
	const bar = defaults.railBarM;
	let lastDrawn = -1;
	for (let i = 1; i < line.length; i++) {
		const a = line[i - 1];
		const b = line[i];
		if (!above(points[i - 1], groundZ) && !above(points[i], groundZ)) continue;
		body.append(squareSegment(lift(a), lift(b), bar));
		const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const posts = Math.max(1, Math.ceil(span / defaults.railPostSpacingM));
		for (let k = 0; k <= posts; k++) {
			if (k === 0 && lastDrawn === i - 1) continue;
			const t = k / posts;
			const foot: Vec3 = [
				a[0] + (b[0] - a[0]) * t,
				a[1] + (b[1] - a[1]) * t,
				a[2] + (b[2] - a[2]) * t
			];
			body.append(squareSegment(foot, lift(foot), bar));
		}
		lastDrawn = i;
	}
}

const planOnly = /* Exact arithmetic: a footprint has zero thickness. */ 0;

function readEnvelope(
	route: readonly Vec3[],
	index: number,
	widthM: number,
	groundZ: number,
	plinth: boolean
) {
	const a = route[index - 1];
	const b = route[index];
	const rise = Math.abs(b[2] - a[2]);
	const high = Math.max(a[2], b[2]);
	// Reserve the approach on the ground, and bound a rising tread by one riser above its nosings.
	const approach = !above(a, groundZ) && !above(b, groundZ);
	const rim = (i: number) => readRibbonRim(route, i, widthM, planOnly).slice(0, 2);
	const ring = [...rim(index - 1), ...rim(index).reverse()];
	const top = ring.map(([x, y, z]): Vec3 => [
		x,
		y,
		approach
			? groundZ + defaults.deckThicknessM
			: Math.min(high, z + Math.min(rise, defaults.stairRiseM))
	]);
	const base = ring.map(([x, y, z]): Vec3 => [
		x,
		y,
		approach || plinth ? groundZ : z - defaults.deckThicknessM
	]);
	return readBlockFaces(top, base);
}

/** Reads clearance envelopes for the flights, landings, ground approaches and optional plinth. */
export function readExternalStairEnvelopes(run: ExternalStairRun) {
	checkRun(run);
	const { points, widthM, groundZ, plinth = false } = run;
	return points.slice(1).flatMap((b, i) => {
		const a = points[i];
		const swept = readEnvelope(points, i + 1, widthM, groundZ, plinth);
		// Flights also have square ends at their treads and stringers.
		return level(a, b)
			? [swept]
			: [
					swept,
					readEnvelope(
						[a, b],
						/* Exact arithmetic: end index of a two-point flight. */ 1,
						widthM,
						groundZ,
						false
					)
				];
	});
}

/** Builds one external stair run with treads, landings, stringers and, optionally, a solid plinth
 * to the ground and a thin handrail on its open side. Slots: `stairs`, `stair-plinth`,
 * `stair-rail`. Anchors `start` and `end` sit on the first and last centerline points. */
export function createExternalStairObject(run: ExternalStairRun) {
	checkRun(run);
	const layers = { stairs: mesh(), 'stair-plinth': mesh(), 'stair-rail': mesh() };
	drawTreads(layers.stairs, run);
	if (run.plinth) drawPlinth(layers['stair-plinth'], run);
	if (run.rail) drawRail(layers['stair-rail'], run, run.rail);
	const normal: Vec3 = /* Exact arithmetic: positive Z axis. */ [0, 0, 1];
	const anchors: Anchor[] = [
		{ name: 'start', position: run.points[0], normal },
		{ name: 'end', position: run.points[run.points.length - 1], normal }
	];
	return createMeshObject(run.id, layers, anchors);
}
