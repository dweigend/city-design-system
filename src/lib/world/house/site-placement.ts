import { bodyDefaults } from '../../../config/house';
import { bounds, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { clipToOutline } from '../../domain/material';
import { collidesWithBodies } from './body-collision';
import type { BodySite } from './body-site';
import {
	readBodyFootprint,
	readBodyPoints,
	readPlacedBodies,
	type BodyRegistry,
	type PlacedBody
} from './body-state';
import { createBodyTransform, origin, readRotation, transformBody } from './body-transform';

export function readSiteCoverage(plan: readonly Vec2[], site: BodySite) {
	return site.floorTriangles.reduce(
		(area, triangle) => area + measurePolygon(clipToOutline(plan, triangle)).area,
		0
	);
}

function readShifts(minimum: number, maximum: number, anchors: readonly number[]) {
	const unchanged = /* Exact arithmetic: no translation. */ 0;
	const edges = [
		...new Set([unchanged, ...anchors.flatMap((anchor) => [anchor - minimum, anchor - maximum])])
	].sort((first, second) => first - second);
	const middle = edges.slice(1).map((edge, index) => (edge + edges[index]) / 2);
	return [...edges, ...middle].sort((first, second) => Math.abs(first) - Math.abs(second));
}

export function placeSiteMass(body: PlacedBody, site: BodySite, entries: BodyRegistry) {
	const local = readRotation({ yaw: -site.yaw });
	const world = readRotation({ yaw: site.yaw });
	const extent = bounds(readBodyPoints(body).map(local));
	if (!extent) return;
	const limits = site.floorTriangles
		.flat()
		.map(([east, north]) => local([east, north, site.datumZ]));
	for (const placed of readPlacedBodies(entries)) {
		const obstruction = bounds(readBodyPoints(placed).map(local));
		if (obstruction) limits.push(obstruction.min, obstruction.max);
	}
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
	const plan = readBodyFootprint(body);
	const area = measurePolygon(plan).area;
	const tolerance = bodyDefaults.bodyCollisionToleranceM ** 2;
	for (const east of eastShifts) {
		for (const north of northShifts) {
			const shift: Vec3 = world([east, north, /* Exact arithmetic: the shift is horizontal. */ 0]);
			const movedPlan = plan.map(([east, north]): Vec2 => [east + shift[0], north + shift[1]]);
			const covered = readSiteCoverage(movedPlan, site);
			if (covered <= 0 || covered < area - Math.min(tolerance, area * Number.EPSILON)) continue;
			const moved = transformBody(body, createBodyTransform(readRotation({}), origin, shift));
			if (!collidesWithBodies(moved, entries)) return moved;
		}
	}
}

export function readStarterSection(site: BodySite, widthM: number, depthM: number) {
	const local = readRotation({ yaw: -site.yaw });
	const world = readRotation({ yaw: site.yaw });
	const centers = [
		site.center,
		...site.floorTriangles.map((triangle): Vec3 => {
			const centroid = measurePolygon(triangle).centroid;
			return centroid ? [...centroid, site.datumZ] : site.center;
		})
	];
	const [siteEast, siteNorth] = local(site.center);
	const tolerance = bodyDefaults.bodyCollisionToleranceM;
	const split = /* Exact arithmetic: halve each dimension per subdivision. */ 2;
	for (
		let width = widthM, depth = depthM;
		width > tolerance && depth > tolerance;
		width /= split, depth /= split
	) {
		for (const center of centers) {
			const [east, north] = local(center);
			const west = east - width / 2;
			const south = north - depth / 2;
			const corners: Vec2[] = [
				[west, south],
				[west + width, south],
				[west + width, south + depth],
				[west, south + depth]
			];
			const ring = corners.map(([east, north]): Vec2 => {
				const [worldEast, worldNorth] = world([east, north, site.datumZ]);
				return [worldEast, worldNorth];
			});
			const area = width * depth;
			const covered = readSiteCoverage(ring, site);
			if (covered > 0 && covered >= area - Math.min(tolerance ** 2, area * Number.EPSILON)) {
				const offsetM: Vec2 = [east - siteEast, north - siteNorth];
				return { width, depth, offsetM };
			}
		}
	}
	throw new RangeError('No founded starter section fits the selected site');
}
