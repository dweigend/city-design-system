import {
	convexHull,
	isPointInsideSimpleRing,
	isSegmentIntersection,
	type Vec2
} from '../../core/geometry';
import { createPolygonIndex } from '../../core/polygon-index';
import { millimetersPerMeter } from '../../core/polyline';
import type { ChannelStep } from '../../domain/channel-migration';
import type { Valley } from '../../domain/valley';

const pointStride = /* Exact arithmetic: packed XY pairs have two coordinates. */ 2;

function reachesShore(outline: readonly Vec2[], sweep: readonly Vec2[]) {
	for (let i = 0; i < outline.length; i++) {
		const a = outline[i];
		const b = outline[(i + 1) % outline.length];
		for (let j = 0; j < sweep.length; j++) {
			if (isSegmentIntersection(sweep[j], sweep[(j + 1) % sweep.length], a, b)) return true;
		}
	}
	return false;
}

function openRing(ring: readonly Vec2[]) {
	const first = ring[0];
	const last = ring[ring.length - 1];
	return first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
}

function point(nodesMm: Int32Array, index: number): Vec2 {
	return [nodesMm[index] / millimetersPerMeter, nodesMm[index + 1] / millimetersPerMeter];
}

type LakeRing = { id: string; lakeId: number; outline: readonly Vec2[] };

function checkWater(sweep: readonly Vec2[], candidates: readonly LakeRing[]) {
	const inside = new Set<number>();
	const isArea = sweep.length > /* Exact arithmetic: a line has at most two extreme points. */ 2;
	for (const { lakeId, outline } of candidates) {
		const reachesWater =
			reachesShore(outline, sweep) || (isArea && isPointInsideSimpleRing(outline[0], sweep));
		if (reachesWater) throw new RangeError('reach-crosses-lake');
		if (!isPointInsideSimpleRing(sweep[0], outline)) continue;
		if (inside.has(lakeId)) inside.delete(lakeId);
		else inside.add(lakeId);
	}
	if (inside.size) throw new RangeError('reach-crosses-lake');
}

export function createLakeGuard({ lakes }: Valley) {
	if (!lakes.length) return undefined;
	const index = createPolygonIndex(
		lakes.flatMap((lake) =>
			lake.rings.map((ring, i) => ({
				id: `${lake.id}/${i}`,
				lakeId: lake.id,
				outline: openRing(ring)
			}))
		)
	);

	function checkCourse(nodes: Int32Array, previous?: Int32Array) {
		for (let i = pointStride; i < nodes.length; i += pointStride) {
			const endpoints = [point(nodes, i - pointStride), point(nodes, i)];
			if (previous) endpoints.push(point(previous, i - pointStride), point(previous, i));
			const candidates = index.readCandidates(endpoints);
			if (!candidates.length) continue;
			// A linearly moving segment stays inside the convex hull of its endpoint paths.
			checkWater(previous ? convexHull(endpoints) : endpoints, candidates);
		}
	}

	return ({ nodesMm, beforeCutMm }: ChannelStep, previous?: Int32Array) => {
		checkCourse(beforeCutMm, previous);
		if (nodesMm !== beforeCutMm) checkCourse(nodesMm);
	};
}
