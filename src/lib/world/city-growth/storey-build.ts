import { distance, measurePolygon, type Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { Part } from '../../core/object';
import { buildHouse, createHouseBuildContext, createHouseDocument, type StyleId } from '../house';

/** Builds the occupied volume of one dated storey on its reserved polygon. Coordinates and
 * elevations are world meters. The prism carries the built body's outline for dated replay. */
export function buildStockStorey(
	ring: readonly Vec2[],
	base: number,
	top: number,
	style: StyleId,
	seed: number
): Extract<Part['shape'], { kind: 'prism' }> {
	const at = required(measurePolygon(ring).centroid, 'stock storey centroid');
	const [a, b] = [ring[0], ring[1]];
	const rotate = Math.atan2(b[1] - a[1], b[0] - a[0]);
	const cos = Math.cos(rotate);
	const sin = Math.sin(rotate);
	const footprint = ring.map(([x, y]): Vec2 => [
		(x - at[0]) * cos + (y - at[1]) * sin,
		(y - at[1]) * cos - (x - at[0]) * sin
	]);
	const height = top - base;
	const document = createHouseDocument({
		seed,
		settings: {
			site: { kind: 'polygon', at, rotate, footprint },
			typology: 'row',
			style,
			height,
			width: Math.max(...ring.map((point) => distance(a, point)))
		}
	});
	const scene = { version: 'scene/1', seed, highestHouseNumber: 1, houses: [document] } as const;
	const context = createHouseBuildContext(scene, document.id, {
		sizing: { datumZ: base, levelHeightM: height }
	});
	const body = required(buildHouse(document, context).geometry.bodies[0], 'built stock storey');
	return {
		kind: 'prism',
		polygon: Object.freeze(body.footprintM.map((point) => Object.freeze(point))),
		base,
		top
	};
}
