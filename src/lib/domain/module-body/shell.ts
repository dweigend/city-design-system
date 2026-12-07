import { defaults } from '../../../config/module-body';
import {
	distance,
	isConvexCounterclockwise,
	length,
	readLoopAreaVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { at, cross, half, minFacets, one, readShellOutline } from './shell-outline';
import type { BodyShellParameters } from './body-model';
import { readBodyFramePoint, rotateBodyDirection, type ResolvedBodyFrame } from './local-frame';

/** One planar face of a shell piece in world metres, wound outward. Holes wind the other way;
 * cuts name the pierce nodes that opened them, in order. */
export type ShellFace = Readonly<{
	face: string;
	outerM: readonly Vec3[];
	exposed: boolean;
	holesM?: readonly (readonly Vec3[])[];
	cuts?: readonly string[];
}>;

/** A plate, coping or collar. An uncut piece is one convex prism whose hidden faces close it.
 * A pierced plate or a collar lists its convex parts for measurement. */
export type ShellPiece = Readonly<{
	id: string;
	kind: 'plate' | 'coping' | 'collar';
	facesM: readonly ShellFace[];
	/** Closed convex parts, each as outward-wound face loops, when the piece is not convex. */
	partsM?: readonly (readonly (readonly Vec3[])[])[];
	/** Pierce opening that a collar frames. */
	opening?: string;
}>;

/** One opening in a plate, in plate coordinates: metres along the inner edge and world height.
 * The ranges hold the collar's outer edge, which is also the cut through the plate. */
export type ShellOpening = Readonly<{
	cut: string;
	plate: number;
	uM: readonly [number, number];
	zM: readonly [number, number];
}>;

/** The resolved shell: inner outline, plates, coping and the leg seats beneath the plates. */
export type ShellGeometry = Readonly<{
	body: string;
	frame: string;
	/** Inner clearance outline in shell coordinates, counterclockwise. */
	outlineLocal: readonly Vec2[];
	thicknessM: number;
	baseZ: number;
	rimZ: number;
	pieces: readonly ShellPiece[];
	/** Top contact of each leg at the underside of the plates, in world metres. */
	legsM: readonly Vec3[];
	/** Openings cut by piercing guests, in cut order. */
	openings: readonly ShellOpening[];
}>;

export function outwardNormal(a: Vec2, b: Vec2): Vec2 {
	const l = distance(a, b);
	return [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
}

/** Moves a counterclockwise ring outward by d along mitred bisectors. */
export function offsetRing(ring: readonly Vec2[], d: number) {
	return ring.map((point, i): Vec2 => {
		const [ax, ay] = outwardNormal(at(ring, i - 1), point);
		const [bx, by] = outwardNormal(point, at(ring, i + 1));
		const k = d / (one + ax * bx + ay * by);
		return [point[0] + k * (ax + bx), point[1] + k * (ay + by)];
	});
}

/** Closed outward-wound faces of a vertical prism over a counterclockwise convex base. */
export function prism(
	base: readonly Vec2[],
	z0: number,
	z1: number,
	names: readonly string[],
	exposed: ReadonlySet<string>,
	place: (point: Vec3) => Vec3
): ShellFace[] {
	const lift = (z: number) => base.map(([x, y]) => place([x, y, z]));
	const [low, high] = [lift(z0), lift(z1)];
	const faces = [
		{ face: 'bottom', outerM: low.toReversed() },
		{ face: 'top', outerM: high },
		...base.map((_, i) => ({
			face: names[i],
			outerM: [low[i], at(low, i + 1), at(high, i + 1), high[i]]
		}))
	];
	return faces.map((face) => {
		const area = length(readLoopAreaVector(face.outerM));
		if (!face.outerM.flat().every(Number.isFinite) || !Number.isFinite(area) || !(area > 0))
			throw new RangeError('Shell face must have finite vertices and positive area');
		return { ...face, exposed: exposed.has(face.face) };
	});
}

const range = ([min, value, max]: readonly number[], step: number) =>
	Object.freeze({ min, default: value, max, step });

/** Fixed plate thickness of a shell in metres. */
export const bodyShellThicknessM = defaults.shellThicknessM;

/** Inspector ranges for shell clearance and rim in metres and the integer facet count. */
export const bodyShellRanges = Object.freeze({
	offsetM: range(defaults.shellOffsetRangeM, defaults.shellOffsetStepM),
	facets: range(defaults.shellFacetRange, one),
	rimM: range(defaults.shellRimRangeM, defaults.shellRimStepM)
});

export const plateFaces = new Set(['outer', 'inner', 'bottom']);
const copingFaces = new Set(['outer', 'inner', 'top', 'bottom']);
export const plateSides = ['outer', 'end-b', 'inner', 'end-a'];

function readLegs(ring: readonly Vec2[], seats: readonly Vec2[]) {
	const legs: Vec2[] = [];
	for (const [i, seat] of seats.entries()) {
		if (cross(at(ring, i - 1), ring[i], at(ring, i + 1)) <= 0) continue;
		if (legs.every((leg) => distance(leg, seat) >= defaults.shellLegSpacingM)) legs.push(seat);
	}
	return legs;
}

function validate(
	{ offsetM, thicknessM, facets, rimM }: BodyShellParameters,
	coresM: readonly (readonly Vec3[])[]
) {
	if (!Number.isInteger(facets) || facets < minFacets)
		throw new RangeError('A shell needs at least three facets');
	if (![offsetM, thicknessM, rimM].every((value) => Number.isFinite(value) && value > 0))
		throw new RangeError('Shell clearance, thickness and rim must be finite and positive');
	if (
		!coresM.length ||
		coresM.some((points) => !points.length || points.some((point) => !point.every(Number.isFinite)))
	)
		throw new RangeError('A shell needs captured core geometry');
}

type Place = (point: Vec3) => Vec3;

function readPieces(
	ring: readonly Vec2[],
	thicknessM: number,
	[baseZ, rimZ]: readonly number[],
	place: Place
) {
	const outer = offsetRing(ring, thicknessM);
	const inner = offsetRing(ring, -defaults.shellCopingLipM);
	const lip = offsetRing(ring, thicknessM + defaults.shellCopingLipM);
	const copingZ = rimZ + defaults.shellCopingM;
	return ring.flatMap((_, i): ShellPiece[] => {
		const j = (i + 1) % ring.length;
		const plate = [outer[i], outer[j], ring[j], ring[i]];
		const coping = [lip[i], lip[j], inner[j], inner[i]];
		// A notch narrower than the plate and lip turns the mitred offsets over.
		if (!isConvexCounterclockwise(plate) || !isConvexCounterclockwise(coping))
			throw new RangeError('Shell plates cross in a narrow notch');
		return [
			{
				id: `plate/${i}`,
				kind: 'plate',
				facesM: prism(plate, baseZ, rimZ, plateSides, plateFaces, place)
			},
			{
				id: `coping/${i}`,
				kind: 'coping',
				facesM: prism(coping, rimZ, copingZ, plateSides, copingFaces, place)
			}
		];
	});
}

/** Builds the shell plates around core points captured before any attachment. Core points
 * turn into shell coordinates; the plates stand on legs at the lift height above the datum and
 * reach the rim above the tallest core. */
export function buildShell(
	params: BodyShellParameters,
	coresM: readonly (readonly Vec3[])[],
	frame: ResolvedBodyFrame,
	datumZ: number
): ShellGeometry {
	validate(params, coresM);
	const { body, offsetM, thicknessM, facets, rimM } = params;
	const [ox, oy, oz] = frame.originM;
	const local = coresM.map((points) =>
		points.map(([x, y, z]): Vec2 => {
			const [u, v] = rotateBodyDirection([x - ox, y - oy, z], -frame.yawRad);
			return [u, v];
		})
	);
	const place: Place = (point) => readBodyFramePoint(frame, point);
	const ring = readShellOutline(local, offsetM, facets);
	const baseZ = datumZ + defaults.shellLiftM - oz;
	const rimZ = Math.max(...coresM.flat().map((point) => point[2])) + rimM - oz;
	if (
		![baseZ, rimZ, baseZ + oz, rimZ + oz].every(Number.isFinite) ||
		!(rimZ > baseZ) ||
		!ring.flat().every(Number.isFinite)
	)
		throw new RangeError('Shell rim must stand above its legs');
	const seats = offsetRing(ring, thicknessM * half);
	const legsM = readLegs(ring, seats).map(([x, y]) => place([x, y, baseZ]));
	if (!legsM.flat().every(Number.isFinite)) throw new RangeError('Shell leg seats must be finite');
	return {
		body,
		frame: frame.frame,
		outlineLocal: ring,
		thicknessM,
		baseZ: baseZ + oz,
		rimZ: rimZ + oz,
		pieces: readPieces(ring, thicknessM, [baseZ, rimZ], place),
		legsM,
		openings: []
	};
}
