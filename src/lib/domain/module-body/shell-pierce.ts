import { defaults } from '../../../config/module-body';
import {
	convexHull,
	dotProduct,
	readLoopAreaVector,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import type { BodyFaceRef } from './body-model';
import { readBodyFramePoint, rotateBodyDirection, type ResolvedBodyFrame } from './local-frame';
import {
	offsetRing,
	outwardNormal,
	plateFaces,
	plateSides,
	prism,
	type ShellFace,
	type ShellGeometry,
	type ShellOpening,
	type ShellPiece
} from './shell';
import { at, half } from './shell-outline';

const range = ([min, value, max]: readonly number[], step: number) =>
	Object.freeze({ min, default: value, max, step });

/** Default cut clearance, rule fraction, least protrusion and the protrusion share range. */
export const bodyPierceDefaults = Object.freeze({
	clearanceM: defaults.pierceClearanceM,
	fraction: defaults.pierceFraction,
	minProtrusionM: defaults.pierceMinProtrusionM,
	protrusion: range(defaults.pierceProtrusionRange, defaults.pierceProtrusionStep)
});

/** A guest box crossing a shell: its eight world corners and its outward unit axis. */
export type PierceGuest = Readonly<{ cornersM: readonly Vec3[]; axis: Vec3 }>;

/** The opening a guest cuts through one plate, in world metres. */
export type PierceOpening = Readonly<{
	host: BodyFaceRef;
	/** Collar outer edge on the outer plate face: the cut through the plate. */
	rimM: readonly Vec3[];
	/** Vertical axis through the opening centre on the outer plate face. */
	bayAxisM: readonly [Vec3, Vec3];
	/** Reach of the guest past the outer face and inside the inner face, in metres. */
	protrusionM: number;
	insideM: number;
}>;

type Plate = Readonly<{
	index: number;
	origin: Vec2;
	u: Vec2;
	n: Vec2;
	/** Usable span along u on both faces, before margins. */
	span: readonly [number, number];
	base: readonly Vec2[];
}>;

const platePattern = /^plate\/(\d+)\/outer$/;
const none = /* Exact arithmetic: origin of plate coordinates. */ 0;
const unit = /* Exact arithmetic: unit step along a plate axis. */ 1;
const boxCorners = /* Exact arithmetic: corners of a box. */ 8;

/** The plate index named by an outer plate face, or undefined for any other face. */
export function readPierceablePlate(shell: ShellGeometry, face: string) {
	const index = Number(platePattern.exec(face)?.[1]);
	return Number.isInteger(index) && index < shell.outlineLocal.length ? index : undefined;
}

function readPlate(shell: ShellGeometry, index: number): Plate {
	const ring = shell.outlineLocal;
	const outer = offsetRing(ring, shell.thicknessM);
	const [a, b] = [ring[index], at(ring, index + 1)];
	const n = outwardNormal(a, b);
	const u: Vec2 = [-n[1], n[0]];
	const along = (point: Vec2) => (point[0] - a[0]) * u[0] + (point[1] - a[1]) * u[1];
	const inner = along(b);
	const outerSpan = [along(outer[index]), along(at(outer, index + 1))];
	return {
		index,
		origin: a,
		u,
		n,
		span: [Math.max(none, outerSpan[0]), Math.min(inner, outerSpan[1])],
		base: [outer[index], at(outer, index + 1), b, a]
	};
}

const local = (plate: Plate, u: number, n: number): Vec2 => [
	plate.origin[0] + u * plate.u[0] + n * plate.n[0],
	plate.origin[1] + u * plate.u[1] + n * plate.n[1]
];

function twiceArea(ring: readonly Vec2[]) {
	return ring.reduce(
		(total, [x, y], i) => total + x * at(ring, i + 1)[1] - at(ring, i + 1)[0] * y,
		none
	);
}

const ccw = (ring: Vec2[]) => (twiceArea(ring) < none ? ring.toReversed() : ring);

/** Plan rectangle u ∈ [u0, u1], n ∈ [n0, n1] of a plate, counterclockwise in shell coordinates. */
const box = (plate: Plate, [u0, u1]: readonly number[], [n0, n1]: readonly number[]) =>
	ccw([local(plate, u0, n0), local(plate, u1, n0), local(plate, u1, n1), local(plate, u0, n1)]);

/** Keeps the part of a convex ring where the value is nonnegative. */
function clip(ring: readonly Vec2[], value: (point: Vec2) => number): Vec2[] {
	const result: Vec2[] = [];
	for (const [i, a] of ring.entries()) {
		const b = at(ring, i + 1);
		const [fa, fb] = [value(a), value(b)];
		if (fa >= none) result.push(a);
		if (fa >= none !== fb >= none) {
			const t = fa / (fa - fb);
			result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
		}
	}
	return result;
}

function toShell(frame: ResolvedBodyFrame, [x, y, z]: Vec3): Vec3 {
	const [ox, oy, oz] = frame.originM;
	return rotateBodyDirection([x - ox, y - oy, z - oz], -frame.yawRad);
}

function toPlate(plate: Plate, [x, y]: readonly number[]): Vec2 {
	const [dx, dy] = [x - plate.origin[0], y - plate.origin[1]];
	return [dx * plate.u[0] + dy * plate.u[1], dx * plate.n[0] + dy * plate.n[1]];
}

const orient = (ring: Vec3[], normal: Vec3) =>
	dotProduct(readLoopAreaVector(ring), normal) < none ? ring.toReversed() : ring;

type Place = (u: number, n: number, z: number) => Vec3;

function placer(frame: ResolvedBodyFrame, plate: Plate): Place {
	return (u, n, z) => {
		const [x, y] = local(plate, u, n);
		return readBodyFramePoint(frame, [x, y, z - frame.originM[2]]);
	};
}

function rect(place: Place, n: number, [u0, u1]: readonly number[], [z0, z1]: readonly number[]) {
	return [place(u0, n, z0), place(u1, n, z0), place(u1, n, z1), place(u0, n, z1)];
}

/** Convex parts of a plate with rectangular cuts that keep clear of each other and its ends. */
function plateParts(
	shell: ShellGeometry,
	frame: ResolvedBodyFrame,
	plate: Plate,
	cuts: readonly ShellOpening[]
) {
	const [baseZ, rimZ] = [shell.baseZ, shell.rimZ].map((z) => z - frame.originM[2]);
	const along = (point: Vec2) => toPlate(plate, point)[0];
	const slab = (low: number, high: number) =>
		clip(
			clip(plate.base, (point) => along(point) - low),
			(point) => high - along(point)
		);
	const solid = (ring: readonly Vec2[], z0: number, z1: number) =>
		prism(ring, z0, z1, plateSides, plateFaces, (point) => readBodyFramePoint(frame, point)).map(
			({ outerM }) => outerM
		);
	// Sweep the plate in strips between every cut edge; each strip keeps the material between
	// the cuts that cover it, so openings may sit side by side or one above another.
	// Edges closer than the placement tolerance share one break, so no strip degenerates.
	const tolerance = defaults.bodyPlacementToleranceM;
	const ends = [-Infinity, ...cuts.flatMap(({ uM }) => uM), Infinity]
		.toSorted((a, b) => a - b)
		.filter((u, i, all) => i === none || u - all[i - 1] > tolerance);
	return ends.slice(1).flatMap((high, i) => {
		const low = ends[i];
		const holes = cuts
			.filter(({ uM }) => uM[0] <= low + tolerance && uM[1] >= high - tolerance)
			.map(({ zM }) => zM.map((z) => z - frame.originM[2]))
			.toSorted((a, b) => a[0] - b[0]);
		const levels = [baseZ, ...holes.flat(), rimZ];
		const ring = slab(low, high);
		return Array.from({ length: holes.length + 1 }, (_, j) =>
			solid(ring, levels[2 * j], levels[2 * j + 1])
		);
	});
}

/** The plate piece with every cut as a hole in its outer and inner face. */
function readPlatePiece(shell: ShellGeometry, frame: ResolvedBodyFrame, plate: Plate): ShellPiece {
	const cuts = shell.openings.filter(({ plate: index }) => index === plate.index);
	const [baseZ, rimZ] = [shell.baseZ, shell.rimZ].map((z) => z - frame.originM[2]);
	const place = placer(frame, plate);
	const faces = prism(plate.base, baseZ, rimZ, plateSides, plateFaces, (point) =>
		readBodyFramePoint(frame, point)
	).map((face): ShellFace => {
		const n = face.face === 'outer' ? shell.thicknessM : face.face === 'inner' ? none : undefined;
		if (n === undefined || !cuts.length) return face;
		const normal = readLoopAreaVector(face.outerM);
		const flipped: Vec3 = [-normal[0], -normal[1], -normal[2]];
		return {
			...face,
			holesM: cuts.map(({ uM, zM }) => orient(rect(place, n, uM, zM), flipped)),
			cuts: cuts.map(({ cut }) => cut)
		};
	});
	return {
		id: `plate/${plate.index}`,
		kind: 'plate',
		facesM: faces,
		...(cuts.length && { partsM: plateParts(shell, frame, plate, cuts) })
	};
}

/** The collar: four bars around the opening, from inside the inner face to past the outer face. */
function readCollar(
	shell: ShellGeometry,
	frame: ResolvedBodyFrame,
	plate: Plate,
	{ cut, uM, zM }: ShellOpening,
	inner: readonly [readonly [number, number], readonly [number, number]]
): ShellPiece {
	const place = placer(frame, plate);
	const depth = [-defaults.pierceCollarInM, shell.thicknessM + defaults.pierceCollarOutM] as const;
	const [[u0, u1], [z0, z1]] = inner;
	const bars: [readonly number[], readonly number[]][] = [
		[[uM[0], u0], zM],
		[[u1, uM[1]], zM],
		[
			[u0, u1],
			[zM[0], z0]
		],
		[
			[u0, u1],
			[z1, zM[1]]
		]
	];
	const oz = frame.originM[2];
	const partsM = bars.map(([u, z]) =>
		prism(box(plate, u, depth), z[0] - oz, z[1] - oz, plateSides, plateFaces, (point) =>
			readBodyFramePoint(frame, point)
		).map(({ outerM }) => outerM)
	);
	const world = (u: number, n: number) => place(u, n, oz);
	const axis = (from: Vec3, to: Vec3): Vec3 => [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
	const nOut = axis(world(none, none), world(none, unit));
	const uOut = axis(world(none, none), world(unit, none));
	const up: Vec3 = [none, none, unit];
	const neg = ([x, y, z]: Vec3): Vec3 => [-x, -y, -z];
	const ring = (n: number, normal: Vec3): ShellFace => ({
		face: n > none ? 'front' : 'back',
		outerM: orient(rect(place, n, uM, zM), normal),
		holesM: [orient(rect(place, n, [u0, u1], [z0, z1]), neg(normal))],
		exposed: true
	});
	const side = (name: string, points: Vec3[], normal: Vec3): ShellFace => ({
		face: name,
		outerM: orient(points, normal),
		exposed: true
	});
	const across = (u: number, z: readonly number[]) => [
		place(u, depth[0], z[0]),
		place(u, depth[1], z[0]),
		place(u, depth[1], z[1]),
		place(u, depth[0], z[1])
	];
	const level = (z: number, u: readonly number[]) => [
		place(u[0], depth[0], z),
		place(u[1], depth[0], z),
		place(u[1], depth[1], z),
		place(u[0], depth[1], z)
	];
	return {
		id: `collar/${cut}`,
		kind: 'collar',
		opening: cut,
		partsM,
		facesM: [
			ring(depth[1], nOut),
			ring(depth[0], neg(nOut)),
			side('reveal-left', across(u0, [z0, z1]), uOut),
			side('reveal-right', across(u1, [z0, z1]), neg(uOut)),
			side('reveal-sill', level(z0, [u0, u1]), up),
			side('reveal-head', level(z1, [u0, u1]), neg(up)),
			side('edge-left', across(uM[0], zM), neg(uOut)),
			side('edge-right', across(uM[1], zM), uOut),
			side('edge-bottom', level(zM[0], uM), neg(up)),
			side('edge-top', level(zM[1], uM), up)
		]
	};
}

/** The guest in plate coordinates: the u-range it sweeps across the collar depth, its height,
 * its reach past the outer face and inside the inner face, and its plan angle to the normal. */
function measureGuest(
	shell: ShellGeometry,
	frame: ResolvedBodyFrame,
	plate: Plate,
	guest: PierceGuest
) {
	if (guest.cornersM.length !== boxCorners)
		throw new RangeError('A piercing guest needs eight box corners');
	const points = guest.cornersM.map((point) => {
		const [x, y, z] = toShell(frame, point);
		const [u, n] = toPlate(plate, [x, y]);
		return { u, n, z: z + frame.originM[2] };
	});
	const [ax, ay] = rotateBodyDirection(guest.axis, -frame.yawRad);
	const [au, an] = toPlate({ ...plate, origin: [none, none] }, [ax, ay]);
	const horizontalLength = Math.hypot(au, an);
	if (!Number.isFinite(horizontalLength) || horizontalLength === none)
		throw new RangeError('Pierce guest needs a nonzero horizontal axis');
	const reach = points.map(({ u, n }) => u * au + n * an);
	const order = reach.map((value, i) => [value, i]).toSorted((a, b) => a[0] - b[0]);
	const tail = /* Exact arithmetic: a box has four corners at each end. */ 4;
	const near = order.slice(0, tail).map(([, i]) => points[i]);
	const far = order.slice(tail).map(([, i]) => points[i]);
	const plan = convexHull(points.map(({ u, n }): Vec2 => [u, n]));
	const strip = [-defaults.pierceCollarInM, shell.thicknessM + defaults.pierceCollarOutM];
	const swept = clip(
		clip(plan, ([, n]) => n - strip[0]),
		([, n]) => strip[1] - n
	).map(([u]) => u);
	const zs = points.map(({ z }) => z);
	return {
		angle: Math.acos(Math.max(-unit, Math.min(unit, an / horizontalLength))),
		protrusionM: Math.min(...far.map(({ n }) => n)) - shell.thicknessM,
		insideM: -Math.max(...near.map(({ n }) => n)),
		u: [Math.min(...swept), Math.max(...swept)] as const,
		z: [Math.min(...zs), Math.max(...zs)] as const
	};
}

function gap(a: ShellOpening, b: ShellOpening) {
	const du = Math.max(none, a.uM[0] - b.uM[1], b.uM[0] - a.uM[1]);
	const dz = Math.max(none, a.zM[0] - b.zM[1], b.zM[0] - a.zM[1]);
	return Math.hypot(du, dz);
}

function validate(
	shell: ShellGeometry,
	plate: Plate,
	measured: ReturnType<typeof measureGuest>,
	opening: ShellOpening
) {
	const margin = defaults.pierceEdgeMarginM;
	if (measured.angle > defaults.pierceMaxObliqueRad)
		throw new RangeError(`Pierce guest meets plate ${plate.index} too obliquely`);
	if (measured.protrusionM < defaults.pierceMinProtrusionM)
		throw new RangeError(`Pierce guest fails to exit plate ${plate.index}`);
	if (measured.insideM < defaults.pierceMinInsideM)
		throw new RangeError(`Pierce guest does not continue inside plate ${plate.index}`);
	if (
		opening.uM[0] < plate.span[0] + margin ||
		opening.uM[1] > plate.span[1] - margin ||
		opening.zM[0] < shell.baseZ + margin ||
		opening.zM[1] > shell.rimZ - margin
	)
		throw new RangeError(`Pierce opening misses the margins of plate ${plate.index}`);
	for (const other of shell.openings) {
		if (other.cut === opening.cut && other.plate === plate.index)
			throw new RangeError(`Duplicate pierce ${opening.cut} on plate ${plate.index}`);
		if (other.plate === plate.index && gap(other, opening) < defaults.pierceOpeningGapM)
			throw new RangeError(`Pierce opening crowds ${other.cut} on plate ${plate.index}`);
	}
}

/** Cuts the full plate thickness where a posed guest crosses the named outer plate face, and
 * frames the cut with a collar of four bars. The guest must meet the plate within the oblique
 * limit, reach past the outer face and continue inside the inner face; the collar keeps the edge
 * margin to the plate ends, legs and rim and the gap to every other opening on the plate. Returns
 * the cut shell and the opening, or throws a RangeError. */
export function buildPiercedShell(
	shell: ShellGeometry,
	frame: ResolvedBodyFrame,
	face: string,
	guest: PierceGuest,
	{ cut, clearanceM }: Readonly<{ cut: string; clearanceM: number }>
): Readonly<{ shell: ShellGeometry; opening: PierceOpening }> {
	const index = readPierceablePlate(shell, face);
	if (index === undefined)
		throw new RangeError(`Pierce host ${shell.body}/${face} is no outer plate face`);
	if (frame.frame !== shell.frame) throw new RangeError('Pierce needs the frame of its shell');
	if (!Number.isFinite(clearanceM) || clearanceM < none)
		throw new RangeError('Pierce clearance must be nonnegative, in metres');
	const plate = readPlate(shell, index);
	const measured = measureGuest(shell, frame, plate, guest);
	const inner = [
		[measured.u[0] - clearanceM, measured.u[1] + clearanceM],
		[measured.z[0] - clearanceM, measured.z[1] + clearanceM]
	] as const;
	const w = defaults.pierceCollarM;
	const opening: ShellOpening = {
		cut,
		plate: index,
		uM: [inner[0][0] - w, inner[0][1] + w],
		zM: [inner[1][0] - w, inner[1][1] + w]
	};
	validate(shell, plate, measured, opening);
	const cutShell = { ...shell, openings: [...shell.openings, opening] };
	const pieces = shell.pieces.flatMap((piece) =>
		piece.id === `plate/${index}` ? [readPlatePiece(cutShell, frame, plate)] : [piece]
	);
	const place = placer(frame, plate);
	const t = shell.thicknessM;
	const centre = (opening.uM[0] + opening.uM[1]) * half;
	return {
		shell: { ...cutShell, pieces: [...pieces, readCollar(cutShell, frame, plate, opening, inner)] },
		opening: {
			host: { body: shell.body, face },
			rimM: rect(place, t, opening.uM, opening.zM),
			bayAxisM: [place(centre, t, opening.zM[0]), place(centre, t, opening.zM[1])],
			protrusionM: measured.protrusionM,
			insideM: measured.insideM
		}
	};
}

/** The plate whose outer face a horizontal ray from the mean of the given points leaves the
 * shell through, with the least distance along the ray from any point to the inner face plane
 * and the greatest to the outer face plane, in metres. Undefined when the ray meets no plate. */
export function readShellExit(
	shell: ShellGeometry,
	frame: ResolvedBodyFrame,
	pointsM: readonly Vec3[],
	direction: Vec3
): Readonly<{ face: string; innerM: number; outerM: number }> | undefined {
	const starts = pointsM.map((point): Vec2 => {
		const [x, y] = toShell(frame, point);
		return [x, y];
	});
	const [dx, dy] = rotateBodyDirection(direction, -frame.yawRad);
	const centre: Vec2 = [
		starts.reduce((total, [x]) => total + x, none) / starts.length,
		starts.reduce((total, [, y]) => total + y, none) / starts.length
	];
	const hits = shell.outlineLocal.flatMap((_, index) => {
		const plate = readPlate(shell, index);
		const facing = dx * plate.n[0] + dy * plate.n[1];
		if (facing <= none) return [];
		const distance = (point: Vec2, n: number) => (n - toPlate(plate, point)[1]) / facing;
		const s = distance(centre, none);
		const [u] = toPlate(plate, [centre[0] + s * dx, centre[1] + s * dy]);
		const [length] = toPlate(plate, at(shell.outlineLocal, index + 1));
		if (s <= none || u < none || u > length) return [];
		return [
			{
				s,
				face: `plate/${index}/outer`,
				innerM: Math.min(...starts.map((point) => distance(point, none))),
				outerM: Math.max(...starts.map((point) => distance(point, shell.thicknessM)))
			}
		];
	});
	const first = hits.toSorted((a, b) => a.s - b.s)[0];
	return first && { face: first.face, innerM: first.innerM, outerM: first.outerM };
}

/** Closed convex material of every piece of a shell, in world metres. */
export function readShellParts({ pieces }: ShellGeometry): (readonly (readonly Vec3[])[])[] {
	return pieces.flatMap(({ facesM, partsM }) => partsM ?? [facesM.map(({ outerM }) => outerM)]);
}
