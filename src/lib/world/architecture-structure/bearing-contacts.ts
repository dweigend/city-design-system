import { areaPaths, FillRule, intersect } from 'clipper2-ts';
import { defaults } from '../../../config/architecture-structure';
import {
	dotProduct,
	isPointInsideSimpleRing,
	measurePointSegmentDistance,
	type Vec2,
	type Vec3
} from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import {
	directBearingGapM,
	isAlteredBody,
	readFacing,
	type BodyPatch,
	type ModuleBody
} from '../../domain/module-body';

function roofHit({ inset, normal, holes }: BodyPatch, [x, y, z]: Vec3) {
	const point: Vec2 = [x, y];
	const height =
		z - dotProduct(normal, [x - inset[0][0], y - inset[0][1], z - inset[0][2]]) / normal[2];
	if (height > z + defaults.frameBearingToleranceM || z - height > directBearingGapM)
		return undefined;
	if (
		holes?.some((hole) =>
			isPointInsideSimpleRing(
				point,
				hole.map(([a, b]): Vec2 => [a, b])
			)
		)
	)
		return undefined;
	const ring = inset.map(([a, b]): Vec2 => [a, b]);
	return isPointInsideSimpleRing(point, ring) ||
		ring.some(
			(a, i) =>
				measurePointSegmentDistance(point, a, ring[(i + 1) % ring.length]) <=
				defaults.frameBearingToleranceM
		)
		? height
		: undefined;
}

function floorRange(patch: BodyPatch, surface: 'loop' | 'inset') {
	const heights = patch[surface].map(([, , z]) => z);
	return heights.length ? [Math.min(...heights), Math.max(...heights)] : undefined;
}

function isWithinSeatHeight(floor: BodyPatch, bearing: BodyPatch) {
	const fitted = floorRange(floor, 'inset');
	const ground = floorRange(bearing, 'loop');
	const seat = floorRange(bearing, 'inset');
	if (!fitted || !ground || !seat) return false;
	const tolerance = defaults.frameBearingToleranceM;
	return fitted.every((z, i) => z >= ground[i] - tolerance && z <= seat[i] + tolerance);
}

/** Finds an actual floor in the cell's bearing interval. Pocket ceilings can face down
 * on the same cell, so each patch must pass the height and area tests on its own. */
export function readFittedGroundPatch(
	placed: readonly BodyPatch[],
	nominal: readonly BodyPatch[],
	cell: string
) {
	const isCellFloor = (patch: BodyPatch) =>
		patch.cell === cell && readFacing(patch.normal) === 'floor';
	const seats = nominal.filter(isCellFloor);
	return placed.find(
		(patch) =>
			isCellFloor(patch) &&
			seats.some(
				(seat) => isWithinSeatHeight(patch, seat) && hasContactArea(patch, seat, seat.loop)
			)
	);
}

/** Tests whether a fitted floor sits directly on the ground or on the stock clearance above it. */
export function readFittedGroundContact(
	placed: readonly BodyPatch[],
	nominal: readonly BodyPatch[],
	cell: string
): boolean {
	return readFittedGroundPatch(placed, nominal, cell) !== undefined;
}

function readContactRegion(floor: BodyPatch, roof: BodyPatch, outer = roof.inset) {
	const [x0, y0] = floor.inset[0];
	const tolerance = defaults.frameBearingToleranceM;
	const ring = (points: readonly Vec3[]) =>
		points.map(([x, y]) => ({
			x: Math.round((x - x0) / tolerance),
			y: Math.round((y - y0) / tolerance)
		}));
	const overlap = intersect(
		[ring(floor.inset), ...(floor.holes ?? []).map(ring)],
		[ring(outer), ...(roof.holes ?? []).map(ring)],
		FillRule.NonZero
	);
	return { overlap, x0, y0, tolerance };
}

function hasContactArea(floor: BodyPatch, roof: BodyPatch, outer?: readonly Vec3[]) {
	return areaPaths(readContactRegion(floor, roof, outer).overlap) > 0;
}

function readContactPoint(
	floor: BodyPatch,
	roof: BodyPatch,
	outer?: readonly Vec3[]
): Vec3 | undefined {
	const { overlap, x0, y0, tolerance } = readContactRegion(floor, roof, outer);
	const corner = overlap.find((ring) => areaPaths([ring]) > 0)?.[0];
	if (!corner) return;
	const east = x0 + corner.x * tolerance;
	const north = y0 + corner.y * tolerance;
	const [floorEast, floorNorth, floorZ] = floor.inset[0];
	const [normalEast, normalNorth, normalZ] = floor.normal;
	return [
		east,
		north,
		floorZ - (normalEast * (east - floorEast) + normalNorth * (north - floorNorth)) / normalZ
	];
}

/** Verified point of actual floor contact on a nominal frame seat. */
export function readFittedSeat(
	floor: BodyPatch,
	nominalFloors: readonly BodyPatch[]
): Vec3 | undefined {
	for (const nominal of nominalFloors) {
		if (floor.cell !== nominal.cell || !isWithinSeatHeight(floor, nominal)) continue;
		const point = readContactPoint(floor, nominal, nominal.loop);
		if (point) return point;
	}
}

/** Verified point of contact between the actual floor and a supporting roof or pocket. */
export function readFittedRest(
	floor: BodyPatch,
	roof: BodyPatch,
	{ levelOnly }: { levelOnly: boolean }
): Vec3 | undefined {
	const height = readContact(floor, roof, readLoopCenter(floor.inset), levelOnly);
	if (height !== undefined) return readContactPoint(floor, roof);
}

function isLevel({ inset }: BodyPatch) {
	return inset.every(
		(point) => Math.abs(point[2] - inset[0][2]) <= defaults.frameBearingToleranceM
	);
}

function levelContact(floor: BodyPatch, roof: BodyPatch) {
	const z = roof.inset[0][2];
	const gap = floor.inset[0][2] - z;
	if (gap < -defaults.frameBearingToleranceM || gap > directBearingGapM) return;
	return hasContactArea(floor, roof) ? z : undefined;
}

function readContact(floor: BodyPatch, roof: BodyPatch, seat: Vec3, altered: boolean) {
	if (isLevel(floor) && isLevel(roof)) return levelContact(floor, roof);
	if (altered) return;
	const height = roofHit(roof, seat);
	return height !== undefined && hasContactArea(floor, roof) ? height : undefined;
}

/** Tests each physical floor patch against the highest eligible roof below it. */
export function readBodyRests(
	bodies: readonly ModuleBody[],
	rests: readonly [string, string][],
	grounded: ReadonlyMap<string, number>
): [string, string][] {
	const framed = new Set(bodies.filter(isAlteredBody).map(({ id }) => id));
	if (!framed.size) return [...rests];
	const altered = new Set(
		bodies.filter(({ inserted, carved }) => inserted || carved).map(({ id }) => id)
	);
	const nominal = new Set(rests.map((pair) => JSON.stringify(pair)));
	const roofs = bodies.flatMap(({ id, patches }) =>
		patches.filter(({ normal }) => readFacing(normal) === 'roof').map((patch) => ({ id, patch }))
	);
	const changedNominal = new Set(
		rests.filter(([, lower]) => framed.has(lower)).map(([upper]) => upper)
	);
	const result = rests.filter(([upper, lower]) => !framed.has(upper) && !framed.has(lower));
	const seen = new Set(result.map((pair) => JSON.stringify(pair)));
	for (const { id, patches, insertHosts } of bodies) {
		const changed = framed.has(id) || changedNominal.has(id);
		// An inserted guest declares the hosts whose pocket floors it may bear on.
		const declared = new Set(insertHosts);
		if (grounded.has(id)) continue;
		for (const floor of patches.filter(({ normal }) => readFacing(normal) === 'floor')) {
			const seat = readLoopCenter(floor.inset);
			let best: { id: string; height: number } | undefined;
			for (const roof of roofs) {
				if (roof.id === id) continue;
				const cut = altered.has(id) || altered.has(roof.id);
				if (cut && !nominal.has(JSON.stringify([id, roof.id])) && !declared.has(roof.id)) continue;
				const height = readContact(floor, roof.patch, seat, cut);
				if (height !== undefined && (!best || height > best.height)) best = { id: roof.id, height };
			}
			if (!best || (!changed && !framed.has(best.id))) continue;
			const pair: [string, string] = [id, best.id];
			const key = JSON.stringify(pair);
			if (!seen.has(key)) result.push(pair);
			seen.add(key);
		}
	}
	return result;
}
