import { areaPathsD, FillRule, unionD } from 'clipper2-ts';
import { bodyDefaults } from '../../../config/house';
import { bounds, convexHull, measurePolygon, type Vec2, type Vec3 } from '../../core/geometry';
import { spanStock } from '../../domain/module-connection';
import { readBodySolids } from './body-collision';
import type { BodySite } from './body-site';
import type { PlacedBody } from './body-state';
import { readSiteLocalPlan } from './site-placement';

const toleranceM = bodyDefaults.bodyCollisionToleranceM;
const planPoint = ([east, north]: Vec3): Vec2 => [east, north];

export function readPlanUnionArea(plans: readonly (readonly Vec2[])[], site: BodySite) {
	const outlines = plans.map((plan) =>
		readSiteLocalPlan(plan, site).map(([east, north]) => ({ x: east, y: north }))
	);
	const decimals = Math.round(-Math.log10(spanStock.toleranceM));
	return areaPathsD(unionD(outlines, [], FillRule.NonZero, decimals));
}

export function readSolidPlans(body: PlacedBody) {
	return readBodySolids(body).flatMap((faces) => {
		const vertices = faces.flat();
		const extent = bounds(vertices);
		return extent ? [{ faces, extent, outline: convexHull(vertices.map(planPoint)) }] : [];
	});
}

type SolidPlan = ReturnType<typeof readSolidPlans>[number];

function readCrossing(from: Vec3, to: Vec3, elevation: number): Vec2[] {
	if (from[2] < elevation === to[2] < elevation) return [];
	const ratio = (elevation - from[2]) / (to[2] - from[2]);
	return [[from[0] + (to[0] - from[0]) * ratio, from[1] + (to[1] - from[1]) * ratio]];
}

export function readSolidPlanInBand(
	{ faces, extent, outline }: SolidPlan,
	bottom: number,
	top: number
) {
	if (Math.min(top, extent.max[2]) - Math.max(bottom, extent.min[2]) <= toleranceM) return [];
	if (bottom <= extent.min[2] && top >= extent.max[2]) return outline;
	const points = faces.flatMap((face) =>
		face.flatMap((from, index) => {
			const to = face[(index + 1) % face.length];
			return [
				...(from[2] >= bottom && from[2] <= top ? [planPoint(from)] : []),
				...readCrossing(from, to, bottom),
				...readCrossing(from, to, top)
			];
		})
	);
	return convexHull(points);
}

export function readGrossFloorArea(bodies: readonly PlacedBody[], site: BodySite) {
	const bands = new Map<number, (readonly Vec2[])[]>();
	for (const body of bodies) {
		const plans = readSolidPlans(body);
		const baseZ = body.pose.origin[2];
		const storyHeightM = body.dimensions[2] / body.stories;
		for (let story = 0; story < body.stories; story++) {
			const bottom = baseZ + story * storyHeightM;
			const top = bottom + storyHeightM;
			const band = Math.round((bottom - site.datumZ) / toleranceM);
			const outlines = bands.get(band) ?? [];
			for (const plan of plans) {
				const outline = readSolidPlanInBand(plan, bottom, top);
				if (outline.length > 0) outlines.push(outline);
			}
			bands.set(band, outlines);
		}
	}
	let area = 0;
	for (const outlines of bands.values())
		area +=
			outlines.length === 1 ? measurePolygon(outlines[0]).area : readPlanUnionArea(outlines, site);
	return area;
}
