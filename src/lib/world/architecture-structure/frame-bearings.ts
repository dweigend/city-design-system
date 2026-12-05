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

function roofHit({ inset, normal }: BodyPatch, [x, y, z]: Vec3) {
	const point: Vec2 = [x, y];
	const height =
		z - dotProduct(normal, [x - inset[0][0], y - inset[0][1], z - inset[0][2]]) / normal[2];
	if (height > z + defaults.frameBearingToleranceM || z - height > directBearingGapM)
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

/** Tests the centre of each physical floor patch against the highest eligible roof below it. */
export function readFrameRests(
	bodies: readonly ModuleBody[],
	rests: readonly [string, string][],
	grounded: ReadonlyMap<string, number>
): [string, string][] {
	const framed = new Set(bodies.filter(hasLocalBodyFrame).map(({ id }) => id));
	if (!framed.size) return [...rests];
	const roofs = bodies.flatMap(({ id, patches }) =>
		patches.filter(({ normal }) => readFacing(normal) === 'roof').map((patch) => ({ id, patch }))
	);
	const changedNominal = new Set(
		rests.filter(([, lower]) => framed.has(lower)).map(([upper]) => upper)
	);
	const result = rests.filter(([upper, lower]) => !framed.has(upper) && !framed.has(lower));
	const seen = new Set(result.map((pair) => JSON.stringify(pair)));
	for (const { id, patches } of bodies) {
		const changed = framed.has(id) || changedNominal.has(id);
		if (grounded.has(id)) continue;
		for (const floor of patches.filter(({ normal }) => readFacing(normal) === 'floor')) {
			const seat = readLoopCenter(floor.inset);
			let best: { id: string; height: number } | undefined;
			for (const roof of roofs) {
				if (roof.id === id) continue;
				const height = roofHit(roof.patch, seat);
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
