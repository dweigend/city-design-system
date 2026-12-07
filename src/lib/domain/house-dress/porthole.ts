import { defaults } from '../../../config/house-dress';
import type { Vec2, Vec3 } from '../../core/geometry';
import { PlaceableObject } from '../../core/object';

/** Builds a glazed porthole in world meters on the supplied mounting point. */
export function buildPorthole(positionM: Vec3): PlaceableObject {
	const [east, north, elevation] = positionM;
	const {
		archigramOpeningSizeM: radius,
		curveSegments,
		openingDepthM,
		collarShareRatio
	} = defaults;
	const ring = (radiusM: number) =>
		Array.from({ length: curveSegments }, (_, corner): Vec2 => {
			const angle = /* Exact arithmetic: one full circle. */ (2 * Math.PI * corner) / curveSegments;
			return [east + radiusM * Math.cos(angle), north + radiusM * Math.sin(angle)];
		});
	const glazing = ring(radius);
	const outside = ring(radius * collarShareRatio);
	const rim = outside.map((point, corner) => {
		const next = (corner + 1) % curveSegments;
		return {
			id: `rim-${corner + 1}`,
			slot: 'rim',
			shape: {
				kind: 'prism',
				polygon: [point, outside[next], glazing[next], glazing[corner]],
				base: elevation - openingDepthM,
				top: elevation + openingDepthM
			}
		} as const;
	});
	const diameter =
		/* Exact arithmetic: radius extends to both sides. */ 2 * radius * collarShareRatio;
	return PlaceableObject.create({
		id: 'porthole',
		slots: ['rim', 'pane'],
		parts: [
			...rim,
			{
				id: 'glazing',
				slot: 'pane',
				shape: {
					kind: 'prism',
					polygon: glazing,
					base: elevation - openingDepthM,
					top: elevation
				}
			}
		],
		footprint: { width: diameter, depth: diameter },
		anchors: []
	});
}
