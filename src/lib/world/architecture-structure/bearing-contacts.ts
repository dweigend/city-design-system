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
	readFoundationCaps,
	type BodyPatch,
	type ModuleBody
} from '../../domain/module-body';

import type { StructureSite } from './systems';

/** Nominal body bearings through addressed floor faces and tree foundation caps. */
export function readNominalRests({ site, occupancy }: StructureSite): [string, string][] {
	const rests = new Map<string, [string, string]>();
	const caps = readFoundationCaps(site);
	for (const [cell, upper] of occupancy) {
		const address = site.space.cell(cell);
		if (!address) continue;
		const restOn = (below: string) => {
			const lower = occupancy.get(below);
			if (lower !== undefined && lower !== upper) {
				const pair: [string, string] = [upper, lower];
				rests.set(JSON.stringify(pair), pair);
			}
		};
		for (const { across, normal } of address.faces)
			if (across !== null && readFacing(normal) === 'floor') restOn(across);
		for (const cap of caps.get(cell) ?? []) restOn(cap);
	}
	return [...rests.values()];
}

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

function isLevel({ inset }: BodyPatch) {
	return inset.every(
		(point) => Math.abs(point[2] - inset[0][2]) <= defaults.frameBearingToleranceM
	);
}

function readContactHeight(floor: BodyPatch, roof: BodyPatch, levelOnly: boolean) {
	if (isLevel(floor) && isLevel(roof)) {
		const height = roof.inset[0][2];
		const gap = floor.inset[0][2] - height;
		if (gap >= -defaults.frameBearingToleranceM && gap <= directBearingGapM) return height;
	} else if (!levelOnly) {
		return roofHit(roof, readLoopCenter(floor.inset));
	}
}

function isCutBody(body: ModuleBody) {
	return Boolean(body.inserted || body.carved);
}

/** A cut body bears only on its nominal or declared host. */
function canCutBodyBearOn(
	upper: ModuleBody,
	host: string,
	isNominalHost: (host: string) => boolean
) {
	return isNominalHost(host) || upper.insertHosts?.includes(host);
}

export function readBearingRoofs(bodies: readonly ModuleBody[]) {
	return bodies.flatMap((body) =>
		body.patches
			.filter(({ normal }) => readFacing(normal) === 'roof')
			.map((patch) => ({ body, patch }))
	);
}

/** All physical roof contacts at the highest bearing level of this floor. */
export function readRoofContacts(
	upper: ModuleBody,
	floor: BodyPatch,
	roofs: ReturnType<typeof readBearingRoofs>,
	isNominalHost: (host: string) => boolean
) {
	const upperIsCut = isCutBody(upper);
	const contacts = roofs.flatMap(({ body, patch }) => {
		if (body.id === upper.id) return [];
		const levelOnly = upperIsCut || isCutBody(body);
		if (levelOnly && !canCutBodyBearOn(upper, body.id, isNominalHost)) return [];
		const height = readContactHeight(floor, patch, levelOnly);
		if (height === undefined) return [];
		const point = readContactPoint(floor, patch);
		return point ? [{ body, patch, point, height }] : [];
	});
	const governingHeight = Math.max(-Infinity, ...contacts.map(({ height }) => height));
	return contacts
		.filter(({ height }) => governingHeight - height <= defaults.frameBearingToleranceM)
		.map(({ body, patch, point: [east, north, floorZ] }) => ({
			body,
			patch,
			point: [
				east,
				north,
				Math.abs(floorZ - governingHeight) <= defaults.frameBearingToleranceM
					? governingHeight
					: floorZ
			] as Vec3
		}));
}

/** Exact-elevation contact for independently placed bodies, including surviving cut rings. */
export function readCoincidentRoofContacts(
	upper: ModuleBody,
	floor: BodyPatch,
	roofs: ReturnType<typeof readBearingRoofs>
) {
	if (!isLevel(floor)) return [];
	return roofs.flatMap(({ body, patch }) => {
		const elevation = patch.inset[0][2];
		if (
			body.id === upper.id ||
			!isLevel(patch) ||
			Math.abs(floor.inset[0][2] - elevation) > defaults.frameBearingToleranceM
		)
			return [];
		const point = readContactPoint(floor, patch);
		return point ? [{ body, patch, point: [point[0], point[1], elevation] as Vec3 }] : [];
	});
}

/** Tests each physical floor patch against the highest eligible roofs below it. */
export function readBodyRests(
	bodies: readonly ModuleBody[],
	rests: readonly [string, string][],
	grounded: ReadonlyMap<string, number>
): [string, string][] {
	const altered = new Set(bodies.filter(isAlteredBody).map(({ id }) => id));
	if (!altered.size) return [...rests];
	const nominal = new Set(rests.map((pair) => JSON.stringify(pair)));
	const roofs = readBearingRoofs(bodies);
	const changedNominal = new Set(
		rests.filter(([, lower]) => altered.has(lower)).map(([upper]) => upper)
	);
	const result = rests.filter(([upper, lower]) => !altered.has(upper) && !altered.has(lower));
	const seen = new Set(result.map((pair) => JSON.stringify(pair)));
	for (const upper of bodies) {
		if (grounded.has(upper.id)) continue;
		const changed = altered.has(upper.id) || changedNominal.has(upper.id);
		const isNominalHost = (host: string) => nominal.has(JSON.stringify([upper.id, host]));
		for (const floor of upper.patches.filter(({ normal }) => readFacing(normal) === 'floor')) {
			for (const { body } of readRoofContacts(upper, floor, roofs, isNominalHost)) {
				if (!changed && !altered.has(body.id)) continue;
				const pair: [string, string] = [upper.id, body.id];
				const key = JSON.stringify(pair);
				if (!seen.has(key)) result.push(pair);
				seen.add(key);
			}
		}
	}
	return result;
}
