import { isPointInsideSimpleRing, isSegmentIntersection, type Vec2 } from '../../core/geometry';
import { createPolygonIndex } from '../../core/polygon-index';
import { millimetersPerMeter } from '../../core/polyline';
import type { ChannelStep } from '../../domain/channel-migration';
import type { Valley } from '../../domain/valley';

function reachesShore(outline: readonly Vec2[], from: Vec2, to: Vec2) {
	for (let i = 0; i < outline.length; i++) {
		const a = outline[i];
		const b = outline[(i + 1) % outline.length];
		if (isSegmentIntersection(from, to, a, b)) return true;
	}
	return false;
}

function openRing(ring: readonly Vec2[]) {
	const first = ring[0];
	const last = ring[ring.length - 1];
	return first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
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
	return ({ nodesMm }: ChannelStep) => {
		for (let i = 2; i < nodesMm.length; i += 2) {
			const from = [
				nodesMm[i - 2] / millimetersPerMeter,
				nodesMm[i - 1] / millimetersPerMeter
			] as const;
			const to = [nodesMm[i] / millimetersPerMeter, nodesMm[i + 1] / millimetersPerMeter] as const;
			const inside = new Set<number>();
			for (const { lakeId, outline } of index.readCandidates([from, to])) {
				if (reachesShore(outline, from, to)) throw new RangeError('reach-crosses-lake');
				if (!isPointInsideSimpleRing(from, outline)) continue;
				if (inside.has(lakeId)) inside.delete(lakeId);
				else inside.add(lakeId);
			}
			if (inside.size) throw new RangeError('reach-crosses-lake');
		}
	};
}
