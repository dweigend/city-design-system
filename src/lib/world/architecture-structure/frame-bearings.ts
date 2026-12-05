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
	hasLocalBodyFrame,
	directBearingGapM,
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

function sinkContact(floor: BodyPatch, roof: BodyPatch) {
	const tolerance = defaults.frameBearingToleranceM;
	const z = roof.inset[0][2];
	const gap = floor.inset[0][2] - z;
	if (
		gap < -tolerance ||
		gap > directBearingGapM ||
		floor.inset.some((point) => Math.abs(point[2] - floor.inset[0][2]) > tolerance) ||
		roof.inset.some((point) => Math.abs(point[2] - z) > tolerance)
	)
		return undefined;
	const [x0, y0] = floor.inset[0];
	const ring = (points: readonly Vec3[]) =>
		points.map(([x, y]) => ({
			x: Math.round((x - x0) / tolerance),
			y: Math.round((y - y0) / tolerance)
		}));
	const overlap = intersect(
		[ring(floor.inset), ...(floor.holes ?? []).map(ring)],
		[ring(roof.inset), ...(roof.holes ?? []).map(ring)],
		FillRule.NonZero
	);
	return areaPaths(overlap) > 0 ? z : undefined;
}

/** Tests the centre of each physical floor patch against the highest eligible roof below it. */
export function readFrameRests(
	bodies: readonly ModuleBody[],
	rests: readonly [string, string][],
	grounded: ReadonlyMap<string, number>
): [string, string][] {
	const framed = new Set(
		bodies
			.filter((body) => body.inserted || body.carved || hasLocalBodyFrame(body))
			.map(({ id }) => id)
	);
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
				if (
					(altered.has(id) || altered.has(roof.id)) &&
					!nominal.has(JSON.stringify([id, roof.id])) &&
					!declared.has(roof.id)
				)
					continue;
				const height =
					altered.has(id) || altered.has(roof.id)
						? sinkContact(floor, roof.patch)
						: roofHit(roof.patch, seat);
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
