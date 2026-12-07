import { bodyDefaults } from '../../../config/house';
import { bounds, measurePolygon, type Bounds3, type Vec2, type Vec3 } from '../../core/geometry';
import { clipToOutline } from '../../domain/material';
import { collidesWithBodies } from './body-collision';
import type { BodySite } from './body-site';
import {
	readBodyFootprint,
	readPlacedBodies,
	type BodyRegistry,
	type PlacedBody
} from './body-state';
import { createBodyTransform, origin, readRotation, transformBody } from './body-transform';

const zero = /* Exact arithmetic: unchanged plan coordinate or horizontal vector. */ 0;
const midpoint = /* Exact arithmetic: the mean of two coordinates. */ 2;

export function readSiteLocalPlan(plan: readonly Vec2[], site: BodySite): Vec2[] {
	const unturn = readRotation({ yaw: -site.yaw });
	return plan.map(([east, north]) => {
		const [localEast, localNorth] = unturn([east - site.center[0], north - site.center[1], zero]);
		return [localEast, localNorth];
	});
}

function readLocalFloor(site: BodySite) {
	return site.floorTriangles.map((triangle) => readSiteLocalPlan(triangle, site));
}

function fitsLocalPlan(plan: readonly Vec2[], floor: readonly (readonly Vec2[])[]) {
	const area = measurePolygon(plan).area;
	const covered = floor.reduce(
		(total, triangle) => total + measurePolygon(clipToOutline(plan, triangle)).area,
		0
	);
	// Bound lost area by the modeling tolerance and allow roundoff proportional to plan area.
	const roundoff = area * Math.sqrt(Number.EPSILON);
	const tolerance = bodyDefaults.bodyCollisionToleranceM;
	const areaTolerance = Math.min(tolerance ** 2, roundoff);
	return covered > 0 && area - covered <= areaTolerance;
}

export function fitsSitePlan(plan: readonly Vec2[], site: BodySite) {
	return fitsLocalPlan(readSiteLocalPlan(plan, site), readLocalFloor(site));
}

function readShifts(minimum: number, maximum: number, anchors: readonly number[]) {
	const edges = [
		...new Set([zero, ...anchors.flatMap((anchor) => [anchor - minimum, anchor - maximum])])
	].sort((first, second) => first - second);
	const middle = edges.slice(1).map((edge, index) => (edge + edges[index]) / midpoint);
	return [...edges, ...middle].sort((first, second) => Math.abs(first) - Math.abs(second));
}

function readPlanBounds(plan: readonly Vec2[]) {
	return bounds(plan.map(([east, north]): Vec3 => [east, north, zero]));
}

function readPlanGap(extent: Bounds3, obstructions: readonly Bounds3[], [east, north]: Vec2) {
	return obstructions.reduce(
		(gap, { min, max }) =>
			Math.min(
				gap,
				Math.max(
					min[0] - extent.max[0] - east,
					extent.min[0] + east - max[0],
					min[1] - extent.max[1] - north,
					extent.min[1] + north - max[1]
				)
			),
		Infinity
	);
}

export function placeSiteMass(body: PlacedBody, site: BodySite, entries: BodyRegistry) {
	const world = readRotation({ yaw: site.yaw });
	const floor = readLocalFloor(site);
	const plan = readSiteLocalPlan(readBodyFootprint(body), site);
	const extent = readPlanBounds(plan);
	if (!extent) return;
	const limits = [...floor.flat()];
	const obstructions = readPlacedBodies(entries).flatMap((placed) => {
		const obstruction = readPlanBounds(readSiteLocalPlan(readBodyFootprint(placed), site));
		if (!obstruction) return [];
		limits.push([obstruction.min[0], obstruction.min[1]], [obstruction.max[0], obstruction.max[1]]);
		return [obstruction];
	});
	const eastShifts = readShifts(
		extent.min[0],
		extent.max[0],
		limits.map(([east]) => east)
	);
	const northShifts = readShifts(
		extent.min[1],
		extent.max[1],
		limits.map(([, north]) => north)
	);
	let best: PlacedBody | undefined;
	let bestGap = -Infinity;
	for (const east of eastShifts) {
		for (const north of northShifts) {
			const gap = readPlanGap(extent, obstructions, [east, north]);
			if (best && gap <= bestGap + bodyDefaults.bodyCollisionToleranceM) continue;
			const movedPlan = plan.map(([across, along]): Vec2 => [across + east, along + north]);
			if (!fitsLocalPlan(movedPlan, floor)) continue;
			const shift = world([east, north, zero]);
			const moved = transformBody(body, createBodyTransform(readRotation({}), origin, shift));
			if (collidesWithBodies(moved, entries)) continue;
			best = moved;
			bestGap = gap;
		}
	}
	return best;
}

function readCenteredPlan([east, north]: Vec2, width: number, depth: number): Vec2[] {
	const west = east - width / midpoint;
	const south = north - depth / midpoint;
	return [
		[west, south],
		[west + width, south],
		[west + width, south + depth],
		[west, south + depth]
	];
}

export function readStarterSection(site: BodySite, widthM: number, depthM: number) {
	const floor = readLocalFloor(site);
	const centers: Vec2[] = [[zero, zero]];
	for (const triangle of floor) {
		const centroid = measurePolygon(triangle).centroid;
		if (centroid) centers.push(centroid);
	}
	const tolerance = bodyDefaults.bodyCollisionToleranceM;
	const split = /* Exact arithmetic: halve each dimension per subdivision. */ 2;
	for (
		let width = widthM, depth = depthM;
		width > tolerance && depth > tolerance;
		width /= split, depth /= split
	) {
		for (const offsetM of centers)
			if (fitsLocalPlan(readCenteredPlan(offsetM, width, depth), floor))
				return { width, depth, offsetM };
	}
	throw new RangeError('No founded starter section fits the selected site');
}
