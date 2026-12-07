import {
	defaults,
	rectangleRing,
	trapezoidRing,
	triangleRing,
	ellRing
} from '../../../config/architecture-study';
import { parcelEdgeId, type Parcel } from '../../domain/cell-space';

const ring = (
	id: string,
	points: readonly (readonly [number, number])[],
	frontage: readonly number[]
): Parcel => ({
	id,
	corners: points.map((position, i) => ({ id: `c${i}`, position })),
	frontage: frontage.map((i) => parcelEdgeId(`c${i}`, `c${(i + 1) % points.length}`)),
	baseZ: /* Exact arithmetic: the sample parcel lies in the ground plane. */ 0,
	storeyCount: defaults.parcelStoreys
});

/** The five parcel shapes of the chapter, each in meters with its street edge. */
export const parcelShapes = {
	rectangle: {
		label: 'Rectangle 20 × 30 m',
		parcel: ring(
			'rectangle',
			rectangleRing,
			/* Exact arithmetic: edge zero faces the street. */ [0]
		)
	},
	trapezoid: {
		label: 'Trapezoid',
		parcel: ring(
			'trapezoid',
			trapezoidRing,
			/* Exact arithmetic: edge zero faces the street. */ [0]
		)
	},
	hexagon: {
		label: 'Hexagon cell',
		parcel: ring(
			'hexagon',
			Array.from({ length: /* Exact arithmetic: a hexagon has six corners. */ 6 }, (_, i) => {
				const angle =
					/* Exact arithmetic: sixty-degree steps with a street-facing edge. */ (i * Math.PI) / 3 -
					Math.PI / 2 -
					Math.PI / 6;
				return [
					defaults.hexParcelRadiusM * Math.cos(angle),
					defaults.hexParcelRadiusM * Math.sin(angle)
				] as const;
			}),
			/* Exact arithmetic: the first two hexagon edges are the frontage. */ [0, 1]
		)
	},
	triangle: {
		label: 'Triangle',
		parcel: ring('triangle', triangleRing, /* Exact arithmetic: edge zero faces the street. */ [0])
	},
	ell: {
		label: 'L',
		parcel: ring('ell', ellRing, /* Exact arithmetic: edge zero faces the street. */ [0])
	}
} as const;

/** Parcel shape keys in menu order. */
export type ParcelShape = keyof typeof parcelShapes;
